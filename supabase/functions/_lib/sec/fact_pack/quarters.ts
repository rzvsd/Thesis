// Copy of apps/dexter-worker/src/fact-pack/quarters.ts, kept the same by its tests/fact-pack/copy.test.ts. Change that file, then copy it here.
// The fiscal quarters of a company from its 10-Qs and 10-Ks, one row each, on the same names, currency and share basis
// as the yearly rows (companyfacts.ts). The rules, because a wrong number is worse than none:
// - A quarter's name comes from its place in the company's fiscal year (the yearly rows know where a year starts and
//   ends), never from the fy and fp a report carries.
// - As in the yearly rows the latest filed amount wins, so a quarter and the same quarter a year before stand as the
//   newest report puts them side by side.
// - A quarter nobody wrote down is the longer period minus the shorter one: same SEC name, same first day, and the
//   shorter one as it stood when the longer one was filed. When only one of the two reports counts the past in a new
//   way, the two do not belong together: then an earlier pair of reports, else a gap.
// - One SEC name per figure for all quarters. Another name fills in only when a report shows both with one amount.
// - Per-share values and share counts come from the quarter's own report and are then moved to the latest share basis.
import {
  type AnnualMapping,
  balanceAt,
  type CompanyFactsJson,
  days,
  debtAt,
  FactIndex,
  type XbrlFact,
} from "./companyfacts.ts";
import {
  type FieldName,
  type FieldSpec,
  g,
  near,
  OTHER_PLANT_FIELD,
  US_GAAP_FIELDS,
  wholeCosts,
} from "./fields.ts";
import { adjustForSplits, type SplitRow } from "./splits.ts";
import type { AnnualFacts, QuarterFacts, StockSplit } from "../../reports/deep_dive_v2/fact_pack.ts";

const REPORTS = /^10-[KQ](\/A)?$/;
const DAY_MS = 86_400_000;

export interface FiscalQuarter {
  label: string;
  fiscal_year: number;
  fiscal_quarter: 1 | 2 | 3 | 4;
  period_start: string;
  period_end: string;
  /** The report that first gave the quarter: a 10-Q, and the 10-K for the fourth quarter. */
  filed: string;
  accession: string;
  form: string;
}

export interface QuarterMapping {
  /** Oldest first, one after the other without a hole. */
  quarters: QuarterFacts[];
  /** Splits since the newest yearly report: the quarters are on the new share basis, the yearly rows are not yet. */
  splitsSinceYear: StockSplit[];
}

const specOf = (field: FieldName): FieldSpec => US_GAAP_FIELDS.find((spec) => spec.field === field)!;
const addDays = (day: string, count: number) =>
  new Date(Date.parse(day) + count * DAY_MS).toISOString().slice(0, 10);
/** 11 to 17 weeks: a few companies have one long quarter. */
const isQuarterLong = (length: number) => length >= 75 && length <= 122;
const isYearLong = (length: number) => length >= 350 && length <= 380;
const isQuarterFact = (fact: XbrlFact) => !!fact.start && isQuarterLong(days(fact.start, fact.end));
const isYearBefore = (before: string, day: string) => Math.abs(days(before, day) - 365) <= 15;
const byFiled = (a: XbrlFact, b: XbrlFact) => (a.filed < b.filed ? -1 : a.filed > b.filed ? 1 : 0);

export function reportsIndex(json: CompanyFactsJson): FactIndex {
  return new FactIndex(json, REPORTS);
}

/** Every quarter with a report of its own, oldest first. Empty for a company without 10-Qs (most foreign ones). */
export function fiscalQuarters(index: FactIndex, mapping: AnnualMapping): FiscalQuarter[] {
  if (mapping.taxonomy !== "us-gaap" || mapping.annual.length === 0) return [];
  const anchors = (["revenue", "net_income", "operating_income", "operating_cash_flow"] as const)
    .flatMap((field) => specOf(field).concepts)
    .flatMap((concept) => index.annualFacts(concept, mapping.currency))
    // A period that ends after its report was filed is a slip.
    .filter((fact) => fact.start && fact.end <= fact.filed);

  // The newest period in a report is what the report is about.
  const about = new Map<string, XbrlFact>();
  for (const fact of anchors) {
    const seen = about.get(fact.accn);
    if (!seen || fact.end > seen.end) about.set(fact.accn, fact);
  }
  const reports = new Map<string, XbrlFact>();
  for (const fact of [...about.values()].sort(byFiled)) {
    if (fact.form.startsWith("10-Q") && !reports.has(fact.end)) reports.set(fact.end, fact);
  }

  const starts = new Map<string, string>();
  for (const fact of anchors) if (isYearLong(days(fact.start!, fact.end))) starts.set(fact.end, fact.start!);
  const lastYear = mapping.annual[mapping.annual.length - 1]!;
  const years = mapping.annual.map((row) => ({
    fiscalYear: row.fiscal_year,
    start: starts.get(row.period_end),
    end: row.period_end,
    row: row as AnnualFacts | undefined,
  }));
  years.push({
    fiscalYear: lastYear.fiscal_year + 1,
    start: addDays(lastYear.period_end, 1),
    end: addDays(lastYear.period_end, 372),
    row: undefined,
  });

  const out: FiscalQuarter[] = [];
  const add = (year: number, quarter: 1 | 2 | 3 | 4, start: string, end: string, report: XbrlFact) =>
    out.push({
      label: `${year}-Q${quarter}`,
      fiscal_year: year,
      fiscal_quarter: quarter,
      period_start: start,
      period_end: end,
      filed: report.filed,
      accession: report.accn,
      form: report.form,
    });
  for (const { fiscalYear, start, end, row } of years) {
    if (!start) continue;
    let next = start;
    let thirdEnd: string | undefined;
    for (const report of [...reports.values()].sort((a, b) => (a.end < b.end ? -1 : 1))) {
      const length = days(start, report.end) + 1;
      if (length < 75 || days(report.end, end) < 60) continue;
      const quarter = length <= 125
        ? 1
        : length >= 160 && length <= 225
        ? 2
        : length >= 245 && length <= 310
        ? 3
        : null;
      if (!quarter || !isQuarterLong(days(next, report.end))) {
        // The quarter before has no report: this one starts where its own three months do.
        const given = anchors.find((fact) => fact.end === report.end && isQuarterFact(fact))?.start;
        if (!quarter || !given) continue;
        next = given;
      }
      add(fiscalYear, quarter, next, report.end, report);
      next = addDays(report.end, 1);
      if (quarter === 3) thirdEnd = report.end;
    }
    const own = row?.accession ? about.get(row.accession) : undefined;
    if (thirdEnd && own?.end === end && isQuarterLong(days(thirdEnd, end))) {
      add(fiscalYear, 4, addDays(thirdEnd, 1), end, own);
    }
  }
  return out;
}

interface Value {
  value: number;
  start: string;
}

/** One SEC name read quarter by quarter. */
class QuarterReader {
  private readonly cache = new Map<string, XbrlFact[]>();

  constructor(
    readonly index: FactIndex,
    readonly currency: string,
  ) {}

  /** Facts over a period, in filing order. */
  facts(concept: string, unit = this.currency): XbrlFact[] {
    const key = `${concept}|${unit}`;
    let list = this.cache.get(key);
    if (!list) {
      list = this.index.annualFacts(concept, unit).filter((fact) => fact.start).sort(byFiled);
      this.cache.set(key, list);
    }
    return list;
  }

  at(concept: string, end: string): Value | undefined {
    const ending = this.facts(concept).filter((fact) => fact.end === end);
    const given = ending.filter(isQuarterFact).pop();
    if (given) return { value: given.val, start: given.start! };
    const longer = ending
      .filter((fact) => days(fact.start!, fact.end) > 122 && days(fact.start!, fact.end) <= 380)
      .sort((a, b) => days(b.start!, b.end) - days(a.start!, a.end) || byFiled(b, a));
    for (const whole of longer) {
      const part = this.facts(concept)
        .filter(
          (fact) =>
            fact.start === whole.start && fact.filed <= whole.filed && isQuarterLong(days(fact.end, end) - 1),
        )
        .pop();
      if (!part || this.countsAnew(concept, whole) !== this.countsAnew(concept, part)) continue;
      return { value: whole.val - part.val, start: addDays(part.end, 1) };
    }
    return undefined;
  }

  /** Does this report give the period, or the same months a year before, another amount than the first report did? */
  private countsAnew(concept: string, fact: XbrlFact): boolean {
    const facts = this.facts(concept);
    const isNew = (one: XbrlFact) => {
      const first = facts.find((other) => other.start === one.start && other.end === one.end)!;
      return !near(one.val, first.val);
    };
    const before = facts.find(
      (other) =>
        other.accn === fact.accn && isYearBefore(other.end, fact.end) &&
        isYearBefore(other.start!, fact.start!),
    );
    return isNew(fact) || (!!before && isNew(before));
  }

  /** Reports show both names for the same months, always with one amount. */
  isSame(a: string, b: string): boolean {
    let shared = 0;
    for (const fact of this.facts(a)) {
      const other = this.facts(b).find(
        (one) => one.accn === fact.accn && one.start === fact.start && one.end === fact.end,
      );
      if (!other) continue;
      if (!near(other.val, fact.val)) return false;
      shared += 1;
    }
    return shared > 0;
  }
}

type Read = (end: string) => Value | undefined;

/** Reads one figure under one name: the one of the yearly rows, else the first that the newest quarter has. */
function readerOf(reader: QuarterReader, spec: FieldSpec, ends: string[], yearly: string | undefined): Read {
  const value = (concept: string, end: string): Value | undefined => {
    const found = reader.at(concept, end);
    if (!found) return undefined;
    const beside = (name: string) => reader.at(g(name), end)?.value;
    if (spec.fits && !spec.fits(found.value, concept.slice(concept.indexOf(":") + 1), beside)) {
      return undefined;
    }
    if (!spec.positive || found.value >= 0) return found;
    // Cash paid. Below zero is a payment only where the company writes its payments that way.
    const writesBelowZero = reader.facts(concept).every((fact) => fact.val <= 0);
    return writesBelowZero ? { ...found, value: -found.value } : undefined;
  };
  const names = [...spec.concepts].sort((a, b) => Number(b === yearly) - Number(a === yearly));
  for (const end of [...ends].reverse()) {
    const main = names.find((name) => value(name, end));
    if (!main) continue;
    const others = names.filter((name) => name !== main && reader.isSame(name, main));
    return (day) => {
      for (const name of [main, ...others]) {
        const found = value(name, day);
        if (found) return found;
      }
      return undefined;
    };
  }
  return () => undefined;
}

/** A per-share value or share count of the quarter's own report, or of a correction to it. */
function ownFact(
  reader: QuarterReader,
  field: FieldName,
  unit: string,
  quarter: FiscalQuarter,
): XbrlFact | undefined {
  for (const concept of specOf(field).concepts) {
    const found = reader
      .facts(concept, unit)
      .filter(
        (fact) =>
          fact.end === quarter.period_end &&
          isQuarterFact(fact) &&
          (fact.accn === quarter.accession ||
            (fact.form.endsWith("/A") && days(quarter.filed, fact.filed) < 300)),
      )
      .pop();
    if (found) return found;
  }
  return undefined;
}

function sharesOutstanding(index: FactIndex, quarter: FiscalQuarter): number | undefined {
  const own = (concept: string, fits: (fact: XbrlFact) => boolean) =>
    index.annualFacts(concept, "shares").filter((fact) => fact.accn === quarter.accession && fits(fact)).pop()
      ?.val;
  return (
    own("dei:EntityCommonStockSharesOutstanding", (fact) => fact.end >= quarter.period_end) ??
      own(g("CommonStockSharesOutstanding"), (fact) => fact.end === quarter.period_end && !fact.start)
  );
}

/** Earnings per share of a fourth quarter, which no report gives. The year's average share count and those of the first
 *  three quarters show the fourth's. Only when every quarter made a profit (a loss leaves shares out of the count), the
 *  counts fit together and the result is close to the year's earnings per share minus the three quarters'. */
function fourthEps(
  rows: AnnualFacts[],
  quarters: FiscalQuarter[],
  k: number,
  year: AnnualFacts | undefined,
): number | undefined {
  const three = [k - 3, k - 2, k - 1];
  const perShare = year?.as_reported?.eps_diluted ?? year?.eps_diluted;
  const counted = year?.as_reported?.shares_diluted ?? year?.shares_diluted;
  const average = rows[k]!.shares_diluted;
  const profit = rows[k]!.net_income;
  if (k < 3 || !perShare || !counted || !average || !profit || profit <= 0 || !year?.net_income) {
    return undefined;
  }
  if (Math.abs(year.net_income / counted / perShare - 1) > 0.02) return undefined;
  const length = (n: number) => days(quarters[n]!.period_start, quarters[n]!.period_end) + 1;
  let whole = average * [...three, k].reduce((sum, n) => sum + length(n), 0);
  let rest = (perShare * counted) / average;
  for (const n of three) {
    const { net_income: earned, shares_diluted: shares, eps_diluted: eps } = rows[n]!;
    if (quarters[n]!.fiscal_year !== quarters[k]!.fiscal_year || !earned || earned <= 0 || !shares || !eps) {
      return undefined;
    }
    whole -= shares * length(n);
    rest -= eps;
  }
  const shares = whole / length(k);
  const last = rows[k - 1]!.shares_diluted!;
  if (shares <= 0 || Math.abs(shares / last - 1) > 0.05) return undefined;
  const eps = profit / shares;
  return Math.abs(eps - rest) <= Math.max(0.03, eps * 0.03) ? Math.round(eps * 100) / 100 : undefined;
}

const FLOWS = ["net_income", "operating_income", "operating_cash_flow"] as const;

/** The newest `count` quarters, oldest first. */
export function mapQuarterFacts(
  json: CompanyFactsJson,
  mapping: AnnualMapping,
  count: number,
): QuarterMapping {
  const index = reportsIndex(json);
  const all = fiscalQuarters(index, mapping);
  let from = Math.max(0, all.length - 1);
  while (
    from > 0 && all.length - from < count && days(all[from - 1]!.period_end, all[from]!.period_start) === 1
  ) {
    from -= 1;
  }
  const quarters = all.slice(from);
  if (quarters.length === 0) return { quarters: [], splitsSinceYear: [] };

  const { currency, annual } = mapping;
  const reader = new QuarterReader(index, currency);
  const ends = quarters.map((quarter) => quarter.period_end);
  const lastYear = annual[annual.length - 1]!;
  const read = (spec: FieldSpec) => readerOf(reader, spec, ends, lastYear.concepts?.[spec.field]);
  const flows = Object.fromEntries(FLOWS.map((field) => [field, read(specOf(field))])) as Record<
    (typeof FLOWS)[number],
    Read
  >;
  const revenue = read(specOf("revenue"));
  const gross = read(specOf("gross_profit"));
  const costs = read({
    field: "gross_profit",
    kind: "duration",
    unit: "money",
    concepts: wholeCosts((name) => index.isReported(name, ends[ends.length - 1]!)),
  });
  const plants = read(specOf("capex"));
  const otherPlants = read(OTHER_PLANT_FIELD);
  const capex: Read = ends.some((end) => plants(end)) ? plants : otherPlants;

  const splitRows: SplitRow[] = quarters.map((quarter) => {
    const end = quarter.period_end;
    const year = quarter.fiscal_quarter === 4 ? annual.find((row) => row.period_end === end) : undefined;
    // Figures for other days than the quarter's are not its figures.
    const on = (read: Read) => {
      const found = read(end);
      return found && Math.abs(days(found.start, quarter.period_start)) <= 3 ? found.value : undefined;
    };
    const row: AnnualFacts = { fiscal_year: quarter.fiscal_year, period_end: end, revenue: on(revenue) };
    for (const field of FLOWS) row[field] = on(flows[field]);
    row.capex = on(capex);
    const cost = on(costs);
    const profit = on(gross) ??
      (row.revenue !== undefined && cost !== undefined ? row.revenue - cost : undefined);
    // More profit than sales: one of the two is not what its name says.
    if (
      profit !== undefined && !(row.revenue !== undefined && row.revenue >= 0 && profit > row.revenue * 1.005)
    ) {
      row.gross_profit = profit;
    }
    if (row.operating_cash_flow !== undefined && row.capex !== undefined) {
      row.free_cash_flow = row.operating_cash_flow - row.capex;
    }
    // The day a year ends is also in the yearly rows: the same figures then.
    row.cash = year ? year.cash : balanceAt(index, specOf("cash").concepts, end, currency);
    row.short_term_investments = year
      ? year.short_term_investments
      : balanceAt(index, specOf("short_term_investments").concepts, end, currency);
    row.debt_total = year ? year.debt_total : debtAt(index, end, currency);

    const filed: SplitRow["filed"] = {};
    const eps = ownFact(reader, "eps_diluted", `${currency}/shares`, quarter);
    if (eps) {
      row.eps_diluted = eps.val;
      filed.eps_diluted = eps.filed;
    }
    const diluted = ownFact(reader, "shares_diluted", "shares", quarter);
    const beside = (name: string) => (name === "NetIncomeLoss" ? row.net_income : row.eps_diluted);
    if (diluted && specOf("shares_diluted").fits!(diluted.val, "", beside)) {
      row.shares_diluted = diluted.val;
      filed.shares_diluted = diluted.filed;
    } else if (year) {
      // The year's average, until fourthEps works out the quarter's.
      row.shares_diluted = year.as_reported?.shares_diluted ?? year.shares_diluted;
      filed.shares_diluted = quarter.filed;
    }
    row.shares_outstanding = year
      ? year.as_reported?.shares_outstanding ?? year.shares_outstanding
      : sharesOutstanding(index, quarter);
    filed.shares_outstanding = quarter.filed;
    return { row, originalFiled: quarter.filed, filed };
  });
  const splits = adjustForSplits(index, splitRows, "us-gaap", currency, isQuarterFact);
  const rows = splitRows.map((entry) => entry.row);

  const facts = quarters.map((quarter, k): QuarterFacts => {
    const row = rows[k]!;
    const eps = row.eps_diluted ??
      (quarter.fiscal_quarter === 4
        ? fourthEps(rows, quarters, k, annual.find((year) => year.period_end === quarter.period_end))
        : undefined);
    const out: QuarterFacts = {
      label: quarter.label,
      fiscal_year: quarter.fiscal_year,
      fiscal_quarter: quarter.fiscal_quarter,
      period_start: quarter.period_start,
      period_end: quarter.period_end,
      filed: quarter.filed,
    };
    const values = {
      revenue: row.revenue,
      gross_profit: row.gross_profit,
      operating_income: row.operating_income,
      net_income: row.net_income,
      eps_diluted: eps,
      operating_cash_flow: row.operating_cash_flow,
      capex: row.capex,
      free_cash_flow: row.free_cash_flow,
      cash: row.cash,
      short_term_investments: row.short_term_investments,
      debt_total: row.debt_total,
      shares_outstanding: row.shares_outstanding,
    };
    for (const [field, value] of Object.entries(values)) {
      if (value !== undefined) out[field as keyof typeof values] = value;
    }
    return out;
  });
  const hasFlows = (row: QuarterFacts) => row.revenue !== undefined || row.net_income !== undefined;
  const first = facts.findIndex(hasFlows);
  return {
    quarters: first < 0 ? [] : facts.slice(first),
    splitsSinceYear: splits.filter((split) => (split.filed ?? "") > (lastYear.filing_date ?? "")),
  };
}
