// Deep Dive 2.0 fact pack: the sourced numbers a report is drawn from (docs/deep-dive/SPEC.md section 7).
// The runner (apps/dexter-worker/src/fact-pack) builds it from SEC XBRL companyfacts and stores it in the report
// as `report.fact_pack`. The renderer only reads it, calculates and draws. Every number shown on the page comes
// from a field here or from a value derived from these fields (derive.ts).
// Keep this file in step with apps/dexter-worker/src/fact-pack/types.ts.

import type { PackCheck } from "../../figure_check/types.ts";
import type { PackReading } from "../../reading/pack.ts";

export const FACT_PACK_VERSION = 1;

/** One fiscal year, as reported in that year's 10-K (or 20-F/40-F). Money in the report currency, units not millions. */
export interface AnnualFacts {
  fiscal_year: number;
  /** Period end date, YYYY-MM-DD. */
  period_end: string;
  /** Filing date of the annual report that first reported this year, YYYY-MM-DD. */
  filing_date?: string;
  form?: string;
  accession?: string;
  revenue?: number;
  gross_profit?: number;
  operating_income?: number;
  pretax_income?: number;
  income_tax?: number;
  net_income?: number;
  eps_diluted?: number;
  operating_cash_flow?: number;
  /** Purchases of property, plant and equipment, as a positive number. */
  capex?: number;
  /** operating_cash_flow - capex, filled by the builder when both exist. */
  free_cash_flow?: number;
  /** Cash paid for buybacks, positive. */
  buybacks?: number;
  /** Cash dividends paid, positive. */
  dividends?: number;
  stock_comp?: number;
  cash?: number;
  short_term_investments?: number;
  /** Current plus long-term debt, including commercial paper when tagged. */
  debt_total?: number;
  /** Shares outstanding: the annual report's cover page count (a 10-K dates it after the period end, a 20-F
   *  at the period end), else the balance sheet count at the period end. */
  shares_outstanding?: number;
  /** Weighted average diluted shares for the year. */
  shares_diluted?: number;
  /** Average number of shares that were there in the year, without those that may still come. */
  shares_basic?: number;
  equity?: number;
  total_assets?: number;
  /** The part of the year's profit that belongs to other owners of its businesses. Where they hold units that become
   *  shares, the share count rises while nobody owns less (Tradeweb: 24% of the profit in 2020, 12% in 2025). */
  profit_of_others?: number;
  /** Money of its customers that it keeps and owes back, as a bank does (WEX: 5.4 billion beside 4.9 of debt). */
  deposits_owed?: number;
  /** Unsold goods and unpaid bills at the year's end (DECISIONS D24). Only the newest three years. */
  inventory?: number;
  receivables?: number;
  /** As in QuarterFacts: only years with the same count show how much the sales grew. */
  recounted_since?: number;
  /** Figures of this year that no report gives beside the year after it with the amount used there (linked.ts): a split,
   *  a business sold since, another way of counting. They are not compared with the years after. */
  unlinked?: string[];
  /** Field name to the XBRL concept that supplied it, e.g. { revenue: "us-gaap:Revenues" }. */
  concepts?: Record<string, string>;
  /** Set only on rows adjusted for a stock split (see FactPack.splits): the values as that year's report gave
   *  them. eps_diluted, shares_diluted and shares_outstanding above are then on the latest year's basis. */
  as_reported?: AsReported;
  /** Fields the number check took out, because the company's report prints another amount. Not the same as zero. */
  left_out?: string[];
}

export interface AsReported {
  eps_diluted?: number;
  shares_diluted?: number;
  shares_outstanding?: number;
}

/** A stock split found in the filings. ratio is new shares per old share: 4 for a 4-for-1 split, 0.1 for a
 *  1-for-10 reverse split. */
export interface StockSplit {
  ratio: number;
  /** The first fiscal year whose own annual report is on the new share basis. */
  effective_fiscal_year: number;
  /** "restatement": a later filing restated earlier per-share values or share counts by the ratio;
   *  "tag": us-gaap:StockholdersEquityNoteStockSplitConversionRatio1. */
  evidence: "restatement" | "tag";
  /** The XBRL concept that showed it. */
  concept: string;
  /** The filing that first showed the new basis, when known. */
  accession?: string;
  filed?: string;
}

export interface FilingRef {
  form: string;
  filing_date: string;
  /** Period of report, YYYY-MM-DD, when the filing has one. */
  period_end?: string;
  accession: string;
  /** 8-K item numbers, e.g. "2.02,9.01". */
  items?: string;
  url?: string;
}

export interface LatestFiling extends FilingRef {
  period_end: string;
  fiscal_year: number;
  fiscal_period: "FY" | "Q1" | "Q2" | "Q3";
  /** The period label the job fingerprint and ticker_coverage use, e.g. "2025-FY" or "2026-Q1". */
  period_label: string;
}

export interface PriceAtFiling {
  value: number;
  /** Trading date of the close, YYYY-MM-DD. */
  date: string;
  source: string;
}

/** One fiscal quarter (quarters.ts). Money in the pack's currency; a missing field is not given by the reports. */
export interface QuarterFacts {
  /** "2026-Q2", in the company's own fiscal year. */
  label: string;
  fiscal_year: number;
  fiscal_quarter: 1 | 2 | 3 | 4;
  period_start: string;
  period_end: string;
  /** The day of the report that first gave the quarter. */
  filed: string;
  /** That report. Absent in packs made before the number check (DECISIONS D22). */
  accession?: string;
  /** How many times the company has counted its sales anew since (a part split off, for example). Absent: never. Only
   *  quarters with the same count can be set against each other. */
  recounted_since?: number;
  revenue?: number;
  gross_profit?: number;
  operating_income?: number;
  net_income?: number;
  eps_diluted?: number;
  operating_cash_flow?: number;
  capex?: number;
  free_cash_flow?: number;
  cash?: number;
  short_term_investments?: number;
  debt_total?: number;
  shares_outstanding?: number;
  /** Figures that the quarter's own report does not give beside the same quarter a year before with the amounts used
   *  here (linked.ts). The two quarters are not compared on them. */
  unlinked?: string[];
  /** As in AnnualFacts. */
  left_out?: string[];
}

/** Set when a period was asked for: the pack holds only what was filed up to that period's report. */
export interface AsOf {
  period: string;
  filed: string;
  /** The company had filed a newer yearly or quarterly report when the Deep Dive was made. */
  older: boolean;
}

export interface PackCustomers {
  /** "found": at least one share. "none": the report says no customer reaches a tenth of sales. "unknown": it does not
   *  say, or we could not read it. */
  status: "found" | "none" | "unknown";
  /** The last day of the year the shares are about. */
  period_end?: string;
  /** Percent of that year's sales, largest first. */
  shares?: number[];
  /** The largest share a year earlier, when the report gives it. */
  before?: number;
}

export interface FactPack {
  version: 1;
  source: "sec_companyfacts";
  ticker: string;
  cik: string;
  entity_name: string;
  currency: string;
  /** MMDD from SEC submissions, e.g. "0927". */
  fiscal_year_end?: string;
  /** SIC code and description from SEC submissions. */
  sic?: string;
  sic_description?: string;
  state_of_incorporation?: string;
  retrieved_at: string;
  latest_filing: LatestFiling | null;
  /** Oldest first, at most 11 years. */
  annual: AnnualFacts[];
  /** Stock splits within the annual rows, oldest first. Present only when there is one: per-share values and
   *  share counts of earlier rows are then adjusted to the latest year's basis (as_reported keeps the originals).
   *  Absent means none was found, not that none happened. */
  splits?: StockSplit[];
  as_of?: AsOf;
  /** The company's newest report, when its numbers could not be used yet: the pack then rests on the one before it. */
  newer_report?: { form: string; filing_date: string; period_end: string };
  /** Oldest first, up to 9 fiscal quarters in a row up to the newest one known. Absent when there are none. */
  quarters?: QuarterFacts[];
  /** Splits since the newest yearly report: `quarters` are on the new share basis, `annual` is not yet. */
  quarter_splits?: StockSplit[];
  /** Periodic and 8-K filings in the 12 months up to the latest filing, newest first. */
  filings: FilingRef[];
  /** Closing price on the filing date. Null until a licensed price source exists (SPEC rule 3). */
  price_at_filing: PriceAtFiling | null;
  /** Data the pack could not fill, e.g. "segments", "regions", "owners", "price_at_filing".
   *  "history_before_currency_change": older years reported only in another currency are left out. */
  missing: string[];
  sources: Array<{ name: string; url: string }>;
  /** The largest customers, read from the yearly report (_lib/before_buy/customers.ts, DECISIONS D24). Absent in packs
   *  made before; such a Deep Dive has no chapter "Let us disagree". */
  customers?: PackCustomers;
  /** What the number check found (_lib/figure_check, DECISIONS D22). Figures that differ are already taken out. */
  check?: PackCheck;
  /** What an AI read in the yearly reports and fixed code found again there (_lib/reading, DECISIONS D39). Absent when
   *  nobody read them: that is not the same as no events. */
  reading?: PackReading;
  /** The reports should have been read and could not be: such a Deep Dive is not sold (DECISIONS D40). */
  reading_failed?: true;
}

/** Was this figure taken out because the report prints another amount? Then a missing part is not zero. */
export const isLeftOut = (row: { left_out?: string[] } | null | undefined, field: string): boolean =>
  Array.isArray(row?.left_out) && row.left_out.includes(field);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** The pack's valid split entries (a positive ratio other than 1 and a whole fiscal year), oldest first. */
export function readSplits(value: unknown): StockSplit[] {
  if (!Array.isArray(value)) return [];
  const out: StockSplit[] = [];
  for (const s of value) {
    if (!isRecord(s)) continue;
    const ratio = s.ratio, year = s.effective_fiscal_year;
    if (typeof ratio !== "number" || !Number.isFinite(ratio) || ratio <= 0 || Math.abs(ratio - 1) < 1e-9) {
      continue;
    }
    if (typeof year !== "number" || !Number.isInteger(year)) continue;
    out.push({
      ratio,
      effective_fiscal_year: year,
      evidence: s.evidence === "tag" ? "tag" : "restatement",
      concept: typeof s.concept === "string" ? s.concept : "",
      ...(typeof s.accession === "string" ? { accession: s.accession } : {}),
      ...(typeof s.filed === "string" ? { filed: s.filed } : {}),
    });
  }
  return out.sort((a, b) => a.effective_fiscal_year - b.effective_fiscal_year);
}

/** The report's fact pack when it has a usable one (version 1, at least one annual row), else null. */
export function readFactPack(report: unknown): FactPack | null {
  if (!isRecord(report)) return null;
  const pack = report.fact_pack;
  if (!isRecord(pack) || pack.version !== FACT_PACK_VERSION) return null;
  if (!Array.isArray(pack.annual) || pack.annual.length === 0) return null;
  const annual = pack.annual.filter((row): row is AnnualFacts =>
    isRecord(row) && typeof row.fiscal_year === "number" && typeof row.period_end === "string"
  );
  if (annual.length === 0) return null;
  annual.sort((a, b) => a.fiscal_year - b.fiscal_year);
  const splits = readSplits(pack.splits);
  const { splits: _drop, ...rest } = pack;
  return {
    ...(rest as unknown as FactPack),
    annual,
    ...(splits.length ? { splits } : {}),
    filings: Array.isArray(pack.filings) ? (pack.filings as FilingRef[]) : [],
    missing: Array.isArray(pack.missing) ? (pack.missing as string[]) : [],
    sources: Array.isArray(pack.sources) ? (pack.sources as FactPack["sources"]) : [],
    price_at_filing: isRecord(pack.price_at_filing)
      ? (pack.price_at_filing as unknown as PriceAtFiling)
      : null,
    latest_filing: isRecord(pack.latest_filing) ? (pack.latest_filing as unknown as LatestFiling) : null,
  };
}
