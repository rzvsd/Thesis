// Key numbers of a company from the SEC company facts file: up to five fiscal years and the newest quarter.
// The years come from the Deep Dive's own code (fact_pack), so the free company page and a Deep Dive show the same
// figures. The rules:
// - a value belongs to its period (start and end dates), never to the year of the filing that repeats it;
// - per filing the first concept in the list wins, and between filings the latest filed value wins;
// - one currency, the one of the newest year; a number the company did not tag is null, never a guess;
// - earnings per share only for years the newest annual report shows, so a stock split never looks like a change,
//   and on the share count of today when the share was split since that report.

import { type AnnualMapping, type CompanyFactsJson, mapAnnualFacts } from "./fact_pack/companyfacts.ts";
import {
  type FieldSpec,
  IFRS_FIELDS,
  isAllSales,
  isOwnProfit,
  isWholePerShare,
  OTHER_PLANT_FIELD,
  partOfOthers,
  US_GAAP_FIELDS,
} from "./fact_pack/fields.ts";
import { mapQuarterFacts } from "./fact_pack/quarters.ts";

export interface YearNumbers {
  fiscal_year: number;
  period_end: string;
  revenue: number | null;
  net_income: number | null;
  operating_income: number | null;
  operating_cash_flow: number | null;
  free_cash_flow: number | null;
  cash: number | null;
  total_assets: number | null;
  equity: number | null;
  eps_diluted: number | null;
}

export interface QuarterNumbers {
  period_end: string;
  revenue: number | null;
  revenue_year_ago: number | null;
  net_income: number | null;
  net_income_year_ago: number | null;
}

export interface KeyNumbers {
  currency: string;
  years: YearNumbers[]; // oldest first
  quarter: QuarterNumbers | null; // null when the newest report is an annual one
}

export interface Fact {
  start?: string;
  end: string;
  val: number;
  accn: string;
  fy?: number | null;
  form: string;
  filed: string;
}

const MAX_YEARS = 5;
const DAY = 86_400_000;
const ANNUAL = /^(10-K|20-F|40-F)(\/A)?$/;
const QUARTERLY = /^10-Q(\/A)?$/;

type Field = keyof Omit<YearNumbers, "fiscal_year" | "period_end" | "free_cash_flow"> | "capex";

// The SEC's names for each number, the same ones the Deep Dive reads.
const plain = (names: string[]) => names.map((name) => name.slice(name.indexOf(":") + 1));
const namesOf = (specs: FieldSpec[]) =>
  Object.fromEntries(specs.map((spec) => [spec.field, plain(spec.concepts)])) as Record<Field, string[]>;
const NAMES = { "us-gaap": namesOf(US_GAAP_FIELDS), "ifrs-full": namesOf(IFRS_FIELDS) };
NAMES["us-gaap"].capex.push(...plain(OTHER_PLANT_FIELD.concepts));

type Taxonomy = Record<string, { units?: Record<string, unknown> } | undefined>;

function isFact(raw: unknown): raw is Fact {
  const f = raw as Partial<Fact> | null;
  return !!f && typeof f.end === "string" && typeof f.val === "number" && Number.isFinite(f.val) &&
    typeof f.accn === "string" && typeof f.form === "string" && typeof f.filed === "string";
}

export function length(f: Fact): number {
  return f.start ? (Date.parse(f.end) - Date.parse(f.start)) / DAY : 0;
}
export const isYear = (f: Fact) => length(f) >= 350 && length(f) <= 380;
const isQuarter = (f: Fact) => length(f) >= 80 && length(f) <= 100;

export class Reader {
  constructor(
    private taxonomy: Taxonomy,
    readonly names: Record<Field, string[]>,
    readonly currency: string,
  ) {}

  concept(name: string, forms: RegExp, unit = this.currency): Fact[] {
    const facts = this.taxonomy[name]?.units?.[unit];
    return Array.isArray(facts) ? facts.filter((f): f is Fact => isFact(f) && forms.test(f.form)) : [];
  }

  // Facts of each concept of a field, best concept first.
  all(field: Field, forms: RegExp, fits: (f: Fact) => boolean): Fact[] {
    const unit = field === "eps_diluted" ? `${this.currency}/shares` : this.currency;
    return this.names[field].flatMap((name) => this.concept(name, forms, unit)).filter(fits);
  }

  // `means`: does the amount stand for the whole figure? A bank's fees or one part of a utility are not its sales.
  // `less`: what to take off it, such as the part of others in a profit.
  value(
    field: Field,
    forms: RegExp,
    fits: (f: Fact) => boolean,
    means: NonNullable<FieldSpec["fits"]> = () => true,
    less: NonNullable<FieldSpec["less"]> = () => 0,
  ): number | null {
    const unit = field === "eps_diluted" ? `${this.currency}/shares` : this.currency;
    let best: Fact | undefined;
    // Best concept first, and only a later filing replaces it: so inside one filing the better concept wins.
    for (const name of this.names[field]) {
      for (const fact of this.concept(name, forms, unit).filter(fits)) {
        if (best && fact.filed <= best.filed) continue;
        const beside = (other: string) =>
          [this.currency, `${this.currency}/shares`, "shares"].flatMap((one) =>
            this.concept(other, forms, one)
          )
            .find((f) => f.accn === fact.accn && f.start === fact.start && f.end === fact.end)?.val;
        if (means(fact.val, name, beside)) best = { ...fact, val: fact.val - less(fact.val, name, beside) };
      }
    }
    return best ? best.val : null;
  }
}

// The yearly rows of one facts file. Three readers ask for them, and mapping a large file takes a while.
const mappings = new WeakMap<object, AnnualMapping>();
export function yearsOf(companyFacts: unknown): AnnualMapping | undefined {
  const facts = companyFacts as Partial<CompanyFactsJson> | null;
  if (!facts?.facts || typeof facts.facts !== "object") return undefined;
  let mapping = mappings.get(facts);
  if (!mapping) mappings.set(facts, mapping = mapAnnualFacts(facts as CompanyFactsJson));
  return mapping.annual.length > 0 ? mapping : undefined;
}

// The quarters of one facts file, and the share splits since its newest yearly report. Kept for the same reason.
const QUARTERS = 12; // eight, each with the same quarter a year before
const quarterMappings = new WeakMap<object, ReturnType<typeof mapQuarterFacts>>();
export function quartersOf(companyFacts: unknown): ReturnType<typeof mapQuarterFacts> {
  const years = yearsOf(companyFacts);
  if (!years) return { quarters: [], splitsSinceYear: [] };
  const facts = companyFacts as CompanyFactsJson;
  let mapping = quarterMappings.get(facts);
  if (!mapping) quarterMappings.set(facts, mapping = mapQuarterFacts(facts, years, QUARTERS));
  return mapping;
}

// By how much a share was split since the newest yearly report: 25 for one old share that is 25 now, else 1.
export function splitSinceYear(companyFacts: unknown): number {
  return quartersOf(companyFacts).splitsSinceYear.reduce((all, split) => all * split.ratio, 1);
}

// The taxonomy and currency of the company's newest year. undefined: not the file we expect, or no year in it.
export function readerOf(companyFacts: unknown): Reader | undefined {
  const mapping = yearsOf(companyFacts);
  if (!mapping?.taxonomy) return undefined;
  const { facts } = companyFacts as { facts: Record<string, Taxonomy> };
  return new Reader(facts[mapping.taxonomy], NAMES[mapping.taxonomy], mapping.currency);
}

const onSplit = (eps: number | null, split: number) =>
  eps === null || split === 1 ? eps : Number((eps / split).toFixed(4));

export function keyNumbersFrom(companyFacts: unknown): KeyNumbers | null {
  const reader = readerOf(companyFacts);
  if (!reader) return null;
  const rows = yearsOf(companyFacts)!.annual.slice(-MAX_YEARS);
  const newestEnd = rows[rows.length - 1].period_end;
  const anchors = [...reader.all("revenue", ANNUAL, isYear), ...reader.all("net_income", ANNUAL, isYear)];
  const newestReports = new Set(anchors.filter((f) => f.end === newestEnd).map((f) => f.accn));

  const split = splitSinceYear(companyFacts);

  const years = rows.map((row): YearNumbers => ({
    fiscal_year: row.fiscal_year,
    period_end: row.period_end,
    revenue: row.revenue ?? null,
    net_income: row.net_income ?? null,
    operating_income: row.operating_income ?? null,
    operating_cash_flow: row.operating_cash_flow ?? null,
    free_cash_flow: row.free_cash_flow ?? null,
    cash: row.cash ?? null,
    total_assets: row.total_assets ?? null,
    equity: row.equity ?? null,
    eps_diluted: onSplit(
      reader.value(
        "eps_diluted",
        ANNUAL,
        (f) => f.end === row.period_end && isYear(f) && newestReports.has(f.accn),
        isWholePerShare,
      ),
      split,
    ),
  }));
  return { currency: reader.currency, years, quarter: newestQuarter(reader, newestEnd) };
}

export function daysBetween(from: string, to: string): number {
  return (Date.parse(to) - Date.parse(from)) / DAY;
}

function newestQuarter(reader: Reader, newestYearEnd: string): QuarterNumbers | null {
  const quarters = [
    ...reader.all("revenue", QUARTERLY, isQuarter),
    ...reader.all("net_income", QUARTERLY, isQuarter),
  ];
  const end = quarters.reduce((max, f) => (f.end > max ? f.end : max), "");
  if (!end || end <= newestYearEnd) return null;
  const now = (f: Fact) => isQuarter(f) && f.end === end;
  const yearAgo = (f: Fact) => isQuarter(f) && Math.abs(daysBetween(f.end, end) - 365) <= 15;
  return {
    period_end: end,
    revenue: reader.value("revenue", QUARTERLY, now, isAllSales),
    revenue_year_ago: reader.value("revenue", QUARTERLY, yearAgo, isAllSales),
    net_income: reader.value("net_income", QUARTERLY, now, isOwnProfit, partOfOthers),
    net_income_year_ago: reader.value("net_income", QUARTERLY, yearAgo, isOwnProfit, partOfOthers),
  };
}
