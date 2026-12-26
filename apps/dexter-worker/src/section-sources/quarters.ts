// The newest quarter of a company, the quarter before it and the same quarter a year earlier, from SEC company facts.
// The rules, because a wrong number is worse than none:
// - A report on the first nine months or the year gives no number for its last quarter alone (and a 10-Q gives cash
//   flows only for the year so far). Such a quarter is the longer period minus the shorter one with the same first day.
// - Quarters are compared only within one XBRL concept, so a change of label never looks like a change of business.
// - No quarter is worked out from an amount that a later report restated, or whose year-ago amount was restated: the
//   two periods may then be counted in different ways, and nothing in the facts shows it.
// - Per-share values are never worked out, and are compared only within one report (a split changes them).
import {
  FactIndex,
  US_GAAP_FIELDS,
  US_GAAP_REVENUE,
  balanceAt,
  days,
  debtAt,
  wholeCosts,
  type CompanyFactsJson,
  type XbrlFact
} from "../fact-pack/companyfacts";
import { g } from "../fact-pack/fields";

const REPORTS = /^10-[KQ](\/A)?$/;
const DAY_MS = 86_400_000;

export const FLOW_FIELDS = [
  "revenue",
  "gross_profit",
  "operating_income",
  "net_income",
  "operating_cash_flow",
  "capex",
  "buybacks",
  "dividends"
] as const;
export type FlowField = (typeof FLOW_FIELDS)[number];
export type QuarterValues = Partial<Record<FlowField | "free_cash_flow" | "eps_diluted", number>>;

export interface Quarter {
  start: string;
  end: string;
  values: QuarterValues;
  /** Some values are worked out: a longer period minus a shorter one. */
  derived: boolean;
}

export interface Balance {
  end: string;
  cash?: number;
  short_term_investments?: number;
  long_term_investments?: number;
  current_assets?: number;
  current_liabilities?: number;
  debt_total?: number;
  equity?: number;
}

export interface QuarterFacts {
  latest: Quarter;
  previous?: Quarter;
  yearAgo?: Quarter;
}

function addDays(day: string, count: number): string {
  return new Date(Date.parse(day) + count * DAY_MS).toISOString().slice(0, 10);
}

/** 11 to 17 weeks: a few companies have a long fourth quarter. */
function isQuarterLong(length: number): boolean {
  return length >= 75 && length <= 120;
}

const differ = (a: number, b: number) => Math.abs(a - b) > Math.abs(b) * 0.005;

/** One period of one concept: the first and the newest filed fact for it. */
interface PeriodFacts {
  start: string;
  end: string;
  first: XbrlFact;
  last: XbrlFact;
  all: XbrlFact[];
}

interface QuarterValue {
  value: number;
  start: string;
  derived: boolean;
  /** A later report gave this period another amount than the first one. */
  changed: boolean;
}

export class QuarterReader {
  readonly index: FactIndex;
  private readonly cache = new Map<string, PeriodFacts[]>();

  constructor(
    json: CompanyFactsJson,
    readonly currency: string
  ) {
    this.index = new FactIndex(json, REPORTS);
  }

  periods(concept: string, unit = this.currency): PeriodFacts[] {
    const key = `${concept}|${unit}`;
    const seen = this.cache.get(key);
    if (seen) return seen;
    const byPeriod = new Map<string, XbrlFact[]>();
    for (const fact of this.index.annualFacts(concept, unit)) {
      if (!fact.start) continue;
      const list = byPeriod.get(`${fact.start}|${fact.end}`) ?? [];
      list.push(fact);
      byPeriod.set(`${fact.start}|${fact.end}`, list);
    }
    const out = [...byPeriod.values()].map((all) => {
      all.sort((a, b) => (a.filed < b.filed ? -1 : a.filed > b.filed ? 1 : 0));
      const first = all[0]!;
      return { start: first.start!, end: first.end, first, last: all[all.length - 1]!, all };
    });
    this.cache.set(key, out);
    return out;
  }

  quarter(concept: string, end: string): QuarterValue | undefined {
    const ending = this.periods(concept).filter((period) => period.end === end);
    const direct = ending
      .filter((period) => isQuarterLong(days(period.start, period.end)))
      .sort((a, b) => (a.last.filed < b.last.filed ? 1 : -1))[0];
    const changed = (period: PeriodFacts) => differ(period.last.val, period.first.val);
    if (direct) return { value: direct.last.val, start: direct.start, derived: false, changed: changed(direct) };
    const longer = ending
      .filter((period) => days(period.start, period.end) > 120 && days(period.start, period.end) <= 380)
      .sort((a, b) => days(b.start, b.end) - days(a.start, a.end));
    for (const whole of longer) {
      const part = this.periods(concept).find(
        (period) => period.start === whole.start && period.end < end && isQuarterLong(days(period.end, end))
      );
      if (!part) continue;
      const used = [whole, part, this.yearBefore(concept, whole), this.yearBefore(concept, part)];
      if (used.some((period) => period && changed(period))) continue;
      return { value: whole.last.val - part.last.val, start: addDays(part.end, 1), derived: true, changed: false };
    }
    return undefined;
  }

  private yearBefore(concept: string, period: PeriodFacts): PeriodFacts | undefined {
    return this.periods(concept).find(
      (other) =>
        Math.abs(days(other.end, period.end) - 365) <= 15 && Math.abs(days(other.start, period.start) - 365) <= 15
    );
  }

  /** Diluted earnings per share of a quarter and of the same quarter a year before, from the same report. */
  epsPair(end: string, yearAgoEnd: string | undefined): { latest?: number; yearAgo?: number } {
    const facts = this.periods("us-gaap:EarningsPerShareDiluted", `${this.currency}/shares`).filter((period) =>
      isQuarterLong(days(period.start, period.end))
    );
    const latest = facts.find((period) => period.end === end)?.last;
    if (!latest) return {};
    const yearAgo = facts
      .find((period) => period.end === yearAgoEnd)
      ?.all.find((fact) => fact.accn === latest.accn);
    return { latest: latest.val, ...(yearAgo ? { yearAgo: yearAgo.val } : {}) };
  }
}

/** The newest quarter with its two comparisons, or null (no 10-Q or 10-K in the facts, as with foreign companies). */
export function readQuarters(json: CompanyFactsJson, currency: string): QuarterFacts | null {
  const reader = new QuarterReader(json, currency);
  const anchors = [...US_GAAP_REVENUE, "us-gaap:NetIncomeLoss", "us-gaap:ProfitLoss"];
  const ends = [...new Set(anchors.flatMap((concept) => reader.periods(concept).map((period) => period.end)))].sort();
  const latestEnd = ends[ends.length - 1];
  if (!latestEnd) return null;
  const latestStart = anchors.map((concept) => reader.quarter(concept, latestEnd)?.start).find(Boolean);
  if (!latestStart) return null;

  const closest = (target: string, within: number) =>
    ends
      .filter((end) => end < latestStart && Math.abs(days(end, target)) <= within)
      .sort((a, b) => Math.abs(days(a, target)) - Math.abs(days(b, target)))[0];
  const previousEnd = closest(addDays(latestStart, -1), 4);
  const yearAgoEnd = closest(addDays(latestEnd, -365), 15);

  const latest: Quarter = { start: latestStart, end: latestEnd, values: {}, derived: false };
  const emptyQuarter = (end: string | undefined): Quarter | undefined => {
    const start = end && anchors.map((concept) => reader.quarter(concept, end)?.start).find(Boolean);
    return end && start ? { start, end, values: {}, derived: false } : undefined;
  };
  const previous = emptyQuarter(previousEnd);
  const yearAgo = emptyQuarter(yearAgoEnd);

  const put = (quarter: Quarter, field: FlowField, found: QuarterValue) => {
    quarter.values[field] = found.value;
    if (found.derived) quarter.derived = true;
  };
  const fill = (field: FlowField, read: (end: string) => QuarterValue | undefined): boolean => {
    const now = read(latest.end);
    if (!now) return false;
    put(latest, field, now);
    const before = yearAgo && read(yearAgo.end);
    if (before) put(yearAgo, field, before);
    // The newest report counts the year-ago quarter in a new way: the quarter before, from an older report, does not
    // belong next to it.
    const last = previous && !before?.changed ? read(previous.end) : undefined;
    if (last) put(previous!, field, last);
    return true;
  };

  let revenueConcept: string | undefined;
  for (const field of FLOW_FIELDS) {
    const spec = US_GAAP_FIELDS.find((entry) => entry.field === field)!;
    const positive = (found: QuarterValue | undefined) => {
      if (!found || !spec.positive) return found;
      // Cash paid. A negative rest means the company moved amounts between lines: not a payment, so no value.
      return found.derived && found.value < 0 ? undefined : { ...found, value: Math.abs(found.value) };
    };
    const read = (name: string, end: string) => {
      const found = positive(reader.quarter(name, end));
      if (!found || !spec.fits) return found;
      const beside = (other: string) => {
        const next = reader.quarter(g(other), end);
        return next?.start === found.start ? next.value : undefined;
      };
      return spec.fits(found.value, name.slice(name.indexOf(":") + 1), beside) ? found : undefined;
    };
    const concept = spec.concepts.find((name) => fill(field, (end) => read(name, end)));
    if (field === "revenue") revenueConcept = concept;
    if (field === "gross_profit" && !concept && revenueConcept) {
      const revenue = revenueConcept;
      wholeCosts((name) => reader.index.isReported(name, latest.end)).find((cost) =>
        fill(field, (end) => {
          const sales = reader.quarter(revenue, end);
          const costs = reader.quarter(cost, end);
          if (!sales || !costs || sales.start !== costs.start) return undefined;
          return { ...sales, value: sales.value - costs.value, derived: sales.derived || costs.derived };
        })
      );
    }
  }
  for (const quarter of [latest, previous, yearAgo]) {
    if (quarter?.values.operating_cash_flow !== undefined && quarter.values.capex !== undefined) {
      quarter.values.free_cash_flow = quarter.values.operating_cash_flow - quarter.values.capex;
    }
  }
  const eps = reader.epsPair(latest.end, yearAgo?.end);
  if (eps.latest !== undefined) latest.values.eps_diluted = eps.latest;
  if (eps.yearAgo !== undefined && yearAgo) yearAgo.values.eps_diluted = eps.yearAgo;

  const filled = (quarter: Quarter | undefined) =>
    quarter && Object.keys(quarter.values).length > 0 ? quarter : undefined;
  if (!filled(latest)) return null;
  return {
    latest,
    ...(filled(previous) ? { previous } : {}),
    ...(filled(yearAgo) ? { yearAgo } : {})
  };
}

const BALANCE_CONCEPTS: Array<[Exclude<keyof Balance, "end" | "debt_total">, string[]]> = [
  ["cash", US_GAAP_FIELDS.find((spec) => spec.field === "cash")!.concepts],
  ["short_term_investments", US_GAAP_FIELDS.find((spec) => spec.field === "short_term_investments")!.concepts],
  [
    "long_term_investments",
    ["us-gaap:MarketableSecuritiesNoncurrent", "us-gaap:AvailableForSaleSecuritiesDebtSecuritiesNoncurrent"]
  ],
  ["current_assets", ["us-gaap:AssetsCurrent"]],
  ["current_liabilities", ["us-gaap:LiabilitiesCurrent"]],
  ["equity", US_GAAP_FIELDS.find((spec) => spec.field === "equity")!.concepts]
];

/** The balance sheet on one day, from 10-Qs and 10-Ks. */
export function readBalance(index: FactIndex, end: string, currency: string): Balance {
  const out: Balance = { end };
  for (const [field, concepts] of BALANCE_CONCEPTS) {
    const rules = US_GAAP_FIELDS.find((spec) => spec.field === field);
    const value = balanceAt(index, concepts, end, currency, rules);
    if (value !== undefined) out[field] = value;
  }
  const debt = debtAt(index, end, currency);
  if (debt !== undefined) out.debt_total = debt;
  return out;
}

/** The newest balance sheet and the one at the last fiscal year end before it. */
export function readBalances(
  json: CompanyFactsJson,
  currency: string,
  yearEnds: string[]
): { latest: Balance; before?: Balance } | null {
  const index = new FactIndex(json, REPORTS);
  const newest = ["us-gaap:Assets", "us-gaap:StockholdersEquity"]
    .flatMap((concept) => index.annualFacts(concept, currency))
    .reduce((max, fact) => (!fact.start && fact.end > max ? fact.end : max), "");
  if (!newest) return null;
  const beforeEnd = yearEnds.filter((end) => days(end, newest) > 20).sort().pop();
  return {
    latest: readBalance(index, newest, currency),
    ...(beforeEnd ? { before: readBalance(index, beforeEnd, currency) } : {})
  };
}

// Money that is not from contracts with customers. At a bank or an insurer the contract tag holds only its fees, so
// there it is not the company's revenue (the same rule as supabase/functions/_lib/sec/sales_quarters.ts).
const NOT_FROM_CONTRACTS = [
  "InterestIncomeExpenseNet",
  "InterestAndDividendIncomeOperating",
  "NoninterestIncome",
  "RevenuesNetOfInterestExpense",
  "PremiumsEarnedNet",
  "RegulatedAndUnregulatedOperatingRevenue"
].map((name) => `us-gaap:${name}`);

/** False when the revenue of this year is known to leave out a real part (5% or more) of what comes in. */
export function revenueIsWhole(
  json: CompanyFactsJson,
  currency: string,
  year: { period_end: string; revenue?: number; concepts?: Record<string, string> }
): boolean {
  if (year.revenue === undefined) return false;
  if (!year.concepts?.revenue?.startsWith("us-gaap:RevenueFromContract")) return true;
  const index = new FactIndex(json, REPORTS);
  return !NOT_FROM_CONTRACTS.some((concept) =>
    index
      .annualFacts(concept, currency)
      .some(
        (fact) =>
          fact.end === year.period_end &&
          fact.start !== undefined &&
          days(fact.start, fact.end) >= 350 &&
          fact.val >= year.revenue! * 0.05
      )
  );
}
