// Deep Dive 2.0: turns a stored report into the facts the renderer draws from. Pure TS (no Deno APIs).
// A report with a usable fact pack (report.fact_pack, see fact_pack.ts) is read as is. An older report without one
// is mapped from financial_analysis.annual_history (the legacy rows) into AnnualFacts, so it renders the same page
// with fewer chapters. Legacy prose is never read: only numbers with a field name are kept.

import {
  type AnnualFacts,
  type AsOf,
  type FactPack,
  type FilingRef,
  type PackCustomers,
  type PriceAtFiling,
  type QuarterFacts,
  readFactPack,
  readSplits,
  type StockSplit,
} from "./fact_pack.ts";
import { onNewestBasis } from "../../sec/fact_pack/splits.ts";
import { isShows, type Kind, KINDS, type OneTime } from "../../reading/events.ts";
import { builderKind } from "./judge.ts";
import { plausible } from "./plausible.ts";
import { isMeasure, type Reason } from "../../reading/reasons.ts";
import type { PackCheck } from "../../figure_check/types.ts";
import { readCheck } from "./number_check.ts";

export interface LatestFilingInfo {
  form: string;
  fiscalYear: number | null;
  /** "FY", "Q1", "Q2", "Q3" or "Q4" (legacy reports can say Q4). */
  fiscalPeriod: string | null;
  filingDate: string | null;
  periodEnd: string | null;
  /** What this Deep Dive is about: "2025-FY", "2026-Q2". Null for legacy reports. */
  label: string | null;
}

/** The share price at one of the company's reports: the SEC's files hold most days, not all. */
export interface ReportDayPrice {
  filed: string;
  on: string;
  price: number;
}

export interface MonthPricePoint {
  /** Day of the price, YYYY-MM-DD. */
  on: string;
  /** Dollars, on the share count of the day the report was made. */
  price: number;
}

export interface ReportFacts {
  mode: "fact_pack" | "legacy";
  ticker: string;
  name: string;
  exchange: string | null;
  /** SIC description (fact pack) or issuer industry/sector (legacy). */
  industry: string | null;
  sic: string | null;
  /** MMDD, e.g. "0927". */
  fiscalYearEnd: string | null;
  currency: string;
  /** Oldest first, one row per fiscal year. */
  annual: AnnualFacts[];
  /** Stock splits the fact pack lists (its rows are already adjusted for them). Empty for legacy reports and
   *  packs that list none; derive.ts then looks for a split in the share counts itself. */
  splits: StockSplit[];
  latestFiling: LatestFilingInfo | null;
  /** Set when the reader asked for this period. */
  asOf: AsOf | null;
  /** The day of a newer report whose numbers were not at the SEC yet when this Deep Dive was made. */
  newerReport: string | null;
  /** Null for reports made before the number check. */
  check: PackCheck | null;
  /** Null for reports made before the chapter "Let us disagree" (DECISIONS D24). */
  customers: PackCustomers | null;
  /** One-time events the yearly reports name; empty when nobody read them. */
  events: OneTime[];
  /** One-time events of the newest quarter and of the same one a year before, from the quarterly report; empty when
   *  nobody read them. `year_end` is the quarter's last day. */
  quarterEvents: OneTime[];
  /** Sentences of its reports that say why a figure moved (_lib/reading/reasons.ts). */
  reasons: Reason[];
  /** Its yearly report names a finance business of its own that lends to its customers. */
  lends: boolean;
  /** Oldest first, one after the other; empty for legacy reports and packs made before quarters were kept. */
  quarters: QuarterFacts[];
  /** Splits since the newest yearly report; `annual` here is already on the new share basis. */
  quarterSplits: StockSplit[];
  /** Newest first. */
  filings: FilingRef[];
  price: PriceAtFiling | null;
  /** One share price a month from the SEC, oldest first; empty when the report was made without them. */
  monthPrices: MonthPricePoint[];
  /** The price at this report, if there is one, and at those of the year before it; newest first. */
  reportPrices: ReportDayPrice[];
  /** The prices of the time before the report, oldest first, for the price action card; null when none were looked up. */
  actionPrices: { end: string; days: Array<[string, number]>; waiting: boolean } | null;
  /** No share split lies between the last yearly report and this one. */
  profitFitsPrice: boolean;
  /** Parts the pack could not fill ("segments", "regions", ...). */
  missing: string[];
  sources: Array<{ name: string; url: string }>;
  generatedAt: string | null;
  retrievedAt: string | null;
  /** Legacy name relationships, names only. */
  relationships: Array<{ name: string; kind: string }>;
  /** True only when the stored report says it is sample data. */
  sample: boolean;
}

type Rec = Record<string, unknown>;

const isRec = (v: unknown): v is Rec => typeof v === "object" && v !== null && !Array.isArray(v);
const num = (v: unknown): number | undefined => (typeof v === "number" && Number.isFinite(v) ? v : undefined);
/** Report text can never form the page's own [[ref:id]] chart-link token (render.ts runs it after escaping). */
const defang = (v: string): string => v.replace(/\[\[ref:/gi, "[[ ref:");
const str = (v: unknown): string | null => (typeof v === "string" && v.trim() ? defang(v.trim()) : null);
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const date = (v: unknown): string | null => {
  const s = str(v);
  return s && DATE.test(s.slice(0, 10)) ? s.slice(0, 10) : null;
};

/** Legacy margins are percent numbers (46.9) in live reports; some old fixtures store fractions (0.469).
 * All margins within ±1 is not enough on its own: a thin-margin company stores 0.8 for 0.8%. Where net profit and
 * sales are on record, the reading closer to the net margin wins. */
function marginScale(rows: Rec[]): number {
  const ms = rows.flatMap((r) => [num(r.gross_margin), num(r.operating_margin)]).filter((v): v is number =>
    v !== undefined
  );
  if (!ms.length || !ms.every((m) => Math.abs(m) <= 1) || !ms.some((m) => Math.abs(m) >= 0.02)) return 1;
  let fraction = 0, percent = 0;
  for (const r of rows) {
    const rev = num(r.revenue), ni = num(r.net_income);
    const m = num(r.operating_margin) ?? num(r.gross_margin);
    if (rev === undefined || rev <= 0 || ni === undefined || m === undefined) continue;
    const netPct = (ni / rev) * 100;
    if (Math.abs(m * 100 - netPct) < Math.abs(m - netPct)) fraction++;
    else percent++;
  }
  return fraction + percent === 0 || fraction > percent ? 100 : 1;
}

/** Maps financial_analysis.annual_history rows to AnnualFacts (oldest first, one per year). Money stays in units. */
export function legacyAnnual(history: unknown): AnnualFacts[] {
  if (!Array.isArray(history)) return [];
  const rows = history.filter((r): r is Rec =>
    isRec(r) && num(r.fiscal_year) !== undefined &&
    (r.period_type === undefined || r.period_type === "annual")
  );
  const scale = marginScale(rows);
  const byYear = new Map<number, AnnualFacts>();
  for (const r of rows) {
    const year = num(r.fiscal_year) as number;
    const revenue = num(r.revenue);
    const gm = num(r.gross_margin);
    const om = num(r.operating_margin);
    const row: AnnualFacts = { fiscal_year: year, period_end: "" };
    if (revenue !== undefined) row.revenue = revenue;
    if (revenue !== undefined && gm !== undefined) row.gross_profit = (gm * scale / 100) * revenue;
    if (revenue !== undefined && om !== undefined) row.operating_income = (om * scale / 100) * revenue;
    const map: Array<[keyof AnnualFacts, string]> = [
      ["net_income", "net_income"],
      ["free_cash_flow", "free_cash_flow"],
      ["debt_total", "debt_total"],
      ["cash", "cash_and_equivalents"],
      ["shares_outstanding", "shares_outstanding"],
    ];
    for (const [to, from] of map) {
      const v = num(r[from]);
      if (v !== undefined) (row as unknown as Rec)[to] = v;
    }
    byYear.set(year, row);
  }
  return [...byYear.values()].sort((a, b) => a.fiscal_year - b.fiscal_year);
}

function legacyLatest(report: Rec): LatestFilingInfo | null {
  const fi = isRec(report.filing_intelligence) ? report.filing_intelligence : null;
  const lf = fi && isRec(fi.latest_filing) ? fi.latest_filing : null;
  if (!lf) return null;
  const form = str(lf.form);
  if (!form || form === "unknown") return null;
  const q = num(lf.fiscal_quarter);
  return {
    form,
    fiscalYear: num(lf.fiscal_year) ?? null,
    fiscalPeriod: /^10-K/.test(form) ? "FY" : q ? `Q${q}` : null,
    filingDate: date(lf.filing_date),
    periodEnd: null,
    label: null,
  };
}

function relationships(report: Rec): ReportFacts["relationships"] {
  const list = Array.isArray(report.name_relationships) ? report.name_relationships : [];
  const out: ReportFacts["relationships"] = [];
  const seen = new Set<string>();
  for (const r of list) {
    if (!isRec(r)) continue;
    const name = str(r.target_ticker);
    if (!name || seen.has(name)) continue;
    seen.add(name);
    out.push({
      name: name.slice(0, 40),
      kind: (str(r.relationship_type) ?? "").replace(/_/g, " ").slice(0, 40),
    });
  }
  return out.slice(0, 24);
}

function validPrice(p: PriceAtFiling | null): PriceAtFiling | null {
  return p && num(p.value) !== undefined && p.value > 0 && date(p.date)
    ? { ...p, date: date(p.date) as string }
    : null;
}

const QUARTER_FIELDS = [
  "recounted_since",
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

function readQuarters(raw: unknown): QuarterFacts[] {
  if (!Array.isArray(raw)) return [];
  return raw.flatMap((q) => {
    if (!isRec(q)) return [];
    const [, year, n] = /^(\d{4})-Q([1-4])$/.exec(str(q.label) ?? "") ?? [];
    const start = date(q.period_start), end = date(q.period_end), filed = date(q.filed);
    if (!year || !start || !end || !filed) return [];
    const out: QuarterFacts = {
      label: `${year}-Q${n}`,
      fiscal_year: Number(year),
      fiscal_quarter: Number(n) as QuarterFacts["fiscal_quarter"],
      period_start: start,
      period_end: end,
      filed,
    };
    for (const field of QUARTER_FIELDS) {
      const v = num(q[field]);
      if (v !== undefined) out[field] = v;
    }
    if (Array.isArray(q.left_out)) out.left_out = q.left_out.filter((x) => typeof x === "string");
    if (Array.isArray(q.unlinked)) out.unlinked = q.unlinked.filter((x) => typeof x === "string");
    return [out];
  }).sort((a, b) => (a.period_end < b.period_end ? -1 : 1));
}

function readAsOf(raw: unknown): AsOf | null {
  if (!isRec(raw)) return null;
  const period = str(raw.period), filed = date(raw.filed);
  return period && /^\d{4}-(FY|Q[1-4])$/.test(period) && filed
    ? { period, filed, older: raw.older === true }
    : null;
}

function readCustomers(raw: unknown): PackCustomers | null {
  if (!isRec(raw)) return null;
  const isShare = (v: unknown): v is number => typeof v === "number" && v > 0 && v <= 100;
  const shares = (Array.isArray(raw.shares) ? raw.shares : []).filter(isShare).sort((a, b) => b - a);
  const end = date(raw.period_end);
  if (raw.status === "found" && shares.length > 0 && end) {
    return {
      status: "found",
      period_end: end,
      shares,
      ...(isShare(raw.before) ? { before: raw.before } : {}),
    };
  }
  return { status: raw.status === "none" ? "none" : "unknown" };
}

/** The events of the pack. Each needs its amount, its year and its sentence. */
function readEventsOf(raw: unknown): OneTime[] {
  if (!isRec(raw) || !Array.isArray(raw.events)) return [];
  return raw.events.flatMap((one) => {
    if (!isRec(one) || typeof one.kind !== "string" || !Object.hasOwn(KINDS, one.kind)) return [];
    const [amount, end, what, quote] = [num(one.amount), date(one.year_end), str(one.what), str(one.quote)];
    if (!amount || amount < 0 || !end || !what || !quote) return [];
    if (!isShows(one.shows) || (one.effect !== "+" && one.effect !== "-")) {
      return [];
    }
    return [{
      kind: one.kind as Kind,
      comes_back: one.comes_back === true,
      year_end: end,
      amount,
      shows: one.shows,
      effect: one.effect,
      ...(one.place === "operating" || one.place === "outside" ? { place: one.place } : {}),
      what,
      quote,
    }];
  });
}

/** The company's own sentences on why a figure moved. */
function readReasonsOf(raw: unknown): Reason[] {
  if (!isRec(raw) || !Array.isArray(raw.reasons)) return [];
  return raw.reasons.flatMap((one) => {
    const quote = isRec(one) ? str(one.quote) : null;
    return isRec(one) && quote && isMeasure(one.of) && (one.span === "year" || one.span === "quarter")
      ? [{ of: one.of, span: one.span, quote }]
      : [];
  });
}

/** report.month_prices.points, [[day, price], ...]; fewer than a year of them is no chart. A Deep Dive on an older
 *  period keeps no price from after its day. */
function monthPrices(report: Rec, until?: string): MonthPricePoint[] {
  const raw = isRec(report.month_prices) ? report.month_prices.points : undefined;
  if (!Array.isArray(raw)) return [];
  const points = raw.flatMap((pair) => {
    const on = Array.isArray(pair) ? date(pair[0]) : null;
    const price = Array.isArray(pair) ? num(pair[1]) : undefined;
    return on && (!until || on <= until) && price !== undefined && price > 0 ? [{ on, price }] : [];
  }).sort((a, b) => (a.on < b.on ? -1 : 1));
  return points.length >= 12 ? points.slice(-121) : [];
}

function reportPrices(report: Rec): ReportDayPrice[] {
  const raw = isRec(report.report_prices) ? report.report_prices.days : undefined;
  return (Array.isArray(raw) ? raw : []).filter(isRec).flatMap((one) => {
    const filed = date(one.filed), on = date(one.on), price = num(one.price);
    return filed && on && price !== undefined && price > 0 ? [{ filed, on, price }] : [];
  }).sort((a, b) => (a.filed < b.filed ? 1 : -1));
}

function actionPrices(report: Rec): ReportFacts["actionPrices"] {
  const raw = isRec(report.action_prices) ? report.action_prices : {};
  const end = date(raw.end);
  if (!end || !Array.isArray(raw.days)) return null;
  const days = raw.days.flatMap((pair): Array<[string, number]> => {
    const on = Array.isArray(pair) ? date(pair[0]) : null,
      price = Array.isArray(pair) ? num(pair[1]) : undefined;
    return on && on <= end && price !== undefined && price > 0 ? [[on, price]] : [];
  }).sort(([a], [b]) => (a < b ? -1 : 1));
  return { end, days, waiting: raw.waiting === true };
}

/** Below this the profit belongs to another class of share (Berkshire Hathaway reports it for the A share). */
const MIN_TIMES = 2;

/** How many times the yearly profit per share the price was when the report came out. Only when both belong to the same
 *  share: one American share of a foreign company can stand for several of its own, or for a part of one. */
export function timesProfit(
  f: ReportFacts,
  price: number,
): { times: number; eps: number; year: number } | null {
  const last = f.annual[f.annual.length - 1];
  const eps = last?.eps_diluted;
  if (!f.profitFitsPrice || f.currency !== "USD" || typeof eps !== "number" || eps <= 0) return null;
  if ([f.latestFiling, ...f.filings].some((one) => /^(20-F|40-F|6-K)/.test(one?.form ?? ""))) return null;
  const times = price / eps;
  return times < MIN_TIMES ? null : { times, eps, year: last.fiscal_year };
}

/** The price at the report on this page, when there is one. */
export function priceAtReport(f: ReportFacts): ReportDayPrice | undefined {
  const filed = f.asOf?.filed ?? f.latestFiling?.filingDate;
  return f.reportPrices.find((one) => one.filed === filed);
}

function issuerText(report: Rec, key: string): string | null {
  return isRec(report.issuer) ? str(report.issuer[key]) : null;
}

const LEGACY_MISSING = ["segments", "regions", "customers", "owners", "filings", "price_at_filing"];

/** "0630": the end of the newest year. The SEC's own field can be wrong (CACI: December, its years end in June). A year of
 *  whole weeks that ends in the first days of a month is one of the month before. */
function yearEndOf(pack: FactPack): string | null {
  const end = date(pack.annual.at(-1)?.period_end);
  if (!end) return str(pack.fiscal_year_end);
  return new Date(Date.parse(end) - 7 * 86_400_000).toISOString().slice(5, 10).replace("-", "");
}

/** Everything the renderer needs from a stored report. Never throws on a malformed report. */
export function readReportFacts(report: unknown): ReportFacts {
  const r: Rec = isRec(report) ? report : {};
  const pack: FactPack | null = readFactPack(r);
  const ticker = (str(r.ticker) ?? pack?.ticker ?? "").toUpperCase().slice(0, 12);
  const name = issuerText(r, "name") ?? str(pack?.entity_name) ?? (ticker || "This company");
  const asOf = readAsOf(pack?.as_of);
  const common = {
    ticker,
    name,
    generatedAt: date(r.generated_at),
    relationships: relationships(r),
    monthPrices: monthPrices(r, asOf?.filed),
    reportPrices: reportPrices(r),
    actionPrices: actionPrices(r),
    profitFitsPrice: isRec(r.report_prices) && r.report_prices.split_since_year !== true,
    asOf,
    newerReport: isRec(pack?.newer_report) ? date(pack.newer_report.filing_date) : null,
    check: readCheck(pack?.check),
    customers: readCustomers(pack?.customers),
    events: readEventsOf(pack?.reading),
    quarterEvents: readEventsOf(isRec(pack?.reading) ? pack.reading.quarter : null),
    reasons: readReasonsOf(pack?.reading),
    lends: isRec(pack?.reading) && isRec(pack.reading.business) && isRec(pack.reading.business.lends) &&
      !builderKind(str(pack.sic)),
    sample: r.sample === true,
  };
  if (pack) {
    const lf = pack.latest_filing;
    const quarterSplits = readSplits(pack.quarter_splits);
    return {
      ...common,
      mode: "fact_pack",
      exchange: issuerText(r, "exchange"),
      industry: str(pack.sic_description) ?? issuerText(r, "industry") ?? issuerText(r, "sector"),
      sic: str(pack.sic),
      fiscalYearEnd: yearEndOf(pack),
      currency: str(pack.currency) ?? "USD",
      annual: plausible(onNewestBasis(pack.annual, quarterSplits), str(pack.sic)),
      quarters: readQuarters(pack.quarters),
      quarterSplits,
      splits: pack.splits ?? [],
      latestFiling: lf
        ? {
          form: str(lf.form) ?? "10-K",
          fiscalYear: num(lf.fiscal_year) ?? null,
          fiscalPeriod: str(lf.fiscal_period),
          filingDate: date(lf.filing_date),
          periodEnd: date(lf.period_end),
          label: str(lf.period_label),
        }
        : null,
      filings: pack.filings.filter((f) => isRec(f) && str(f.form) && date(f.filing_date))
        .map((f) => ({
          ...f,
          form: str(f.form) as string,
          items: typeof f.items === "string" ? defang(f.items) : undefined,
        }))
        .sort((a, b) => (a.filing_date < b.filing_date ? 1 : a.filing_date > b.filing_date ? -1 : 0)),
      price: validPrice(pack.price_at_filing),
      missing: pack.missing.filter((m) => typeof m === "string").map(defang),
      sources: pack.sources.filter((s) => isRec(s) && str(s.name)).map((s) => ({
        ...s,
        name: str(s.name) as string,
        url: typeof s.url === "string" ? defang(s.url) : "",
      })),
      retrievedAt: date(pack.retrieved_at),
    };
  }
  const fa = isRec(r.financial_analysis) ? r.financial_analysis : {};
  const latest = legacyLatest(r);
  return {
    ...common,
    mode: "legacy",
    exchange: issuerText(r, "exchange"),
    industry: issuerText(r, "industry") ?? issuerText(r, "sector"),
    sic: null,
    fiscalYearEnd: null,
    currency: issuerText(r, "currency") ?? "USD",
    annual: legacyAnnual(fa.annual_history),
    quarters: [],
    quarterSplits: [],
    splits: [],
    latestFiling: latest,
    filings: latest
      ? [{
        form: latest.form,
        filing_date: latest.filingDate ?? "",
        accession: "",
        ...(latest.periodEnd ? { period_end: latest.periodEnd } : {}),
      }]
      : [],
    price: null,
    missing: [...LEGACY_MISSING],
    sources: [],
    retrievedAt: null,
  };
}

/** The day a Deep Dive was made: when its figures were read. A copy for a second reader has a generated_at of its own. */
export function madeOn(f: ReportFacts): string | null {
  return f.retrievedAt ?? f.generatedAt;
}

/** The as-of date of the report: the latest filing's date, else the latest annual row's, else generation. */
export function asOfDate(f: ReportFacts): string | null {
  const last = f.annual[f.annual.length - 1];
  return f.latestFiling?.filingDate ?? date(last?.filing_date) ?? f.generatedAt;
}
