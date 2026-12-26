// The six check figures of a company, from its SEC company facts file. Only for the newest period it reported on: a
// number it stopped giving is "not reported", not an older one. A margin needs sales and profit for the same days.
import { US_GAAP_FIELDS, wholeCosts } from "../sec/fact_pack/companyfacts.ts";
import { type FieldSpec, OTHER_PLANT_FIELD } from "../sec/fact_pack/fields.ts";
import type { CompanyHistory, HistoryYear } from "../sec/history.ts";
import { daysBetween, type Fact, isYear, length, type Reader, readerOf } from "../sec/key_numbers.ts";
import { type SalesQuarter, salesQuartersFrom } from "../sec/sales_quarters.ts";
import { type Flow, Flows } from "./flows.ts";
import {
  type Basis,
  type CheckFigures,
  type Metric,
  type MetricFigure,
  METRICS,
  notReported,
} from "./metrics.ts";

const REPORTS = /^10-[KQ](\/A)?$/;
const QUARTERLY = /^10-Q(\/A)?$/;
const ANY = /^(10-K|10-Q|20-F|40-F)(\/A)?$/;

// The tags of the Deep Dive's fact pack, best first.
const plain = (tag: string) => tag.replace("us-gaap:", "");
const specsOf = (field: string) => US_GAAP_FIELDS.filter((spec) => spec.field === field);
const tagsOf = (field: string) => specsOf(field).flatMap((spec) => spec.concepts.map(plain));

interface Value {
  value: number;
  tag: string;
}

const sameDays = (a: Flow, b: Flow) => a.end === b.end && Math.abs(daysBetween(a.start, b.start)) <= 3;
// "+ 0" turns -0 into 0.
const percent = (part: number, whole: number) => Math.round((part / whole) * 1000) / 10 + 0;
const millions = (amount: number) => Math.round(amount / 1e6) + 0;

// Growth from nothing or from a loss means nothing, and 14 weeks are not compared with 13.
function growth(now: Flow, before: Flow | null): number | null {
  if (!before || before.val <= 0) return null;
  const longer = daysBetween(now.start, now.end) - daysBetween(before.start, before.end);
  return Math.abs(longer) > 3 ? null : percent(now.val - before.val, before.val);
}

// `history`: the yearly figures of the same file, for a company that reports no quarters.
export function checkFiguresFrom(companyFacts: unknown, history: CompanyHistory | null): CheckFigures | null {
  const reader = readerOf(companyFacts);
  if (!reader) return null;
  const facts = [...reader.names.revenue, ...reader.names.net_income]
    .flatMap((tag) => reader.concept(tag, ANY))
    // A period that ends after its report was filed is a slip.
    .filter((f) => f.start && f.end <= f.filed);
  const newestYear = lastEnd(facts.filter(isYear));
  const hasQuarters = facts.some((f) => QUARTERLY.test(f.form) && daysBetween(f.end, newestYear) < 370);
  return hasQuarters ? quarterly(companyFacts, reader, facts) : yearly(history, facts);
}

const lastEnd = (facts: Fact[]) => facts.reduce((max, f) => (f.end > max ? f.end : max), "");
const filedOn = (facts: Fact[], end: string) =>
  facts.filter((f) => f.end === end).reduce((min, f) => (!min || f.filed < min ? f.filed : min), "");

function quarterly(companyFacts: unknown, reader: Reader, facts: Fact[]): CheckFigures {
  const reports = facts.filter((f) => REPORTS.test(f.form) && length(f) >= 80);
  const end = lastEnd(reports);
  const quarterBefore = lastEnd(reports.filter((f) => {
    const days = daysBetween(f.end, end);
    return days >= 75 && days <= 125;
  }));

  const sales = salesQuartersFrom(companyFacts);
  const read = new Map<string, Flows>();
  const flows = (tag: string) => {
    if (!read.has(tag)) read.set(tag, new Flows(reader.concept(tag, REPORTS)));
    return read.get(tag)!;
  };
  const salesAt = (day: string) => sales.find((q) => q.end === day);
  const lately = (list: Fact[]) => list.some((f) => daysBetween(f.end, end) < 370);
  const costs = wholeCosts((name) =>
    [reader.currency, "Restaurant", "restaurant"]
      .some((unit) => lately(reader.concept(plain(name), REPORTS, unit)))
  ).map(plain);

  // What the reports give for the same quarter, or the same twelve months, under another name.
  const besideQuarter = (day: string) => (name: string) => flows(name).quarter(day)?.val;
  // For money spent on plants: any amount of the last year under a name says that there are more parts.
  const besideYear = (day: string) => (name: string) =>
    flows(name).twelveMonths(day)?.val ??
      reader.concept(name, REPORTS).find((f) => f.val !== 0 && f.end <= day && daysBetween(f.end, day) < 370)
        ?.val;

  // The tags of a figure that mean what they say in this quarter.
  const fitting = (field: string, day: string) =>
    specsOf(field).flatMap((spec) =>
      spec.concepts.map(plain).filter((tag) => {
        const value = flows(tag).quarter(day)?.val;
        return value !== undefined && (!spec.fits || spec.fits(value, tag, besideQuarter(day)));
      })
    );

  // The first tag that gives a profit for the days of the sales.
  const margin = (tags: string[], day: string, isCost = false): Value | null => {
    const q = salesAt(day);
    if (!q || q.sales <= 0) return null;
    for (const tag of tags) {
      const found = flows(tag).quarter(day);
      if (!found || !sameDays(found, asFlow(q))) continue;
      return { value: percent(isCost ? q.sales - found.val : found.val, q.sales), tag };
    }
    return null;
  };
  const at: Record<Metric, (day: string) => Value | null> = {
    sales_growth: (day) => {
      const q = salesAt(day);
      const value = q ? growth(asFlow(q), yearAgo(q)) : null;
      return value === null ? null : { value, tag: q!.tag };
    },
    profit_growth: (day) => {
      for (const tag of fitting("net_income", day)) {
        const q = flows(tag).quarter(day);
        if (!q) continue;
        const value = growth(q, q.before);
        return value === null ? null : { value, tag };
      }
      return null;
    },
    gross_margin: (day) => {
      const found = margin(tagsOf("gross_profit"), day) ?? margin(costs, day, true);
      // More profit than sales: one of the two is not what its name says.
      return found && found.value <= 100 ? found : null;
    },
    operating_margin: (day) => margin(fitting("operating_income", day), day),
    net_margin: (day) => margin(fitting("net_income", day), day),
    free_cash_flow: (day) => {
      const over = (specs: FieldSpec[]) => {
        for (const { concepts, fits } of specs) {
          for (const tag of concepts.map(plain)) {
            const found = flows(tag).twelveMonths(day);
            if (found && (!fits || fits(found.val, tag, besideYear(day)))) return { ...found, tag };
          }
        }
        return null;
      };
      const cash = over(specsOf("operating_cash_flow"));
      const spent = over([...specsOf("capex"), OTHER_PLANT_FIELD]);
      if (!cash || !spent || !sameDays(cash, spent)) return null;
      return { value: millions(cash.val - Math.abs(spent.val)), tag: `${cash.tag} ${spent.tag}` };
    },
  };

  const metrics = METRICS.map((metric): MetricFigure => {
    const now = at[metric](end);
    if (!now) return notReported(metric);
    const before = quarterBefore ? at[metric](quarterBefore) : null;
    // Another tag may count something else.
    const previous = before?.tag === now.tag ? before.value : null;
    return figure(metric, now.value, end, metric === "free_cash_flow" ? "twelve_months" : "quarter", [
      previous,
      quarterBefore,
    ]);
  });
  return { currency: reader.currency, period_end: end, filed: filedOn(reports, end), metrics };
}

function figure(
  metric: Metric,
  value: number,
  period_end: string,
  basis: Basis,
  [previous, day]: [number | null, string],
): MetricFigure {
  return {
    metric,
    value,
    period_end,
    basis,
    previous_value: previous,
    previous_period_end: previous === null ? null : day,
  };
}

const asFlow = (q: SalesQuarter): Flow => ({ start: q.start, end: q.end, val: q.sales });
const yearAgo = (q: SalesQuarter): Flow | null =>
  q.year_ago === null ? null : { start: q.year_ago_start!, end: q.year_ago_end!, val: q.year_ago };

// The Deep Dive's own yearly figures.
function yearly(history: CompanyHistory | null, facts: Fact[]): CheckFigures | null {
  const years = history?.years ?? [];
  const last = years[years.length - 1];
  if (!history || !last) return null;
  // A year that is missing in between leaves a gap.
  const yearBefore = (year: HistoryYear | undefined) => {
    const before = year && years[years.indexOf(year) - 1];
    return before && Math.abs(daysBetween(before.period_end, year.period_end) - 365) <= 15
      ? before
      : undefined;
  };
  const grown = (now: number | null, before: number | null | undefined) =>
    now === null || !before || before <= 0 ? null : percent(now - before, before);
  const rounded = (value: number | null) => value === null ? null : Math.round(value * 10) / 10 + 0;
  const at = (metric: Metric, year: HistoryYear | undefined): number | null => {
    if (!year) return null;
    switch (metric) {
      case "sales_growth":
        return grown(year.revenue, yearBefore(year)?.revenue);
      case "profit_growth":
        return grown(year.net_income, yearBefore(year)?.net_income);
      case "gross_margin":
        return rounded(year.gross_margin);
      case "operating_margin":
        return rounded(year.operating_margin);
      case "net_margin":
        return year.net_income === null || !year.revenue || year.revenue < 0
          ? null
          : percent(year.net_income, year.revenue);
      case "free_cash_flow":
        return year.free_cash_flow === null ? null : millions(year.free_cash_flow);
    }
  };
  const before = yearBefore(last);
  return {
    currency: history.currency,
    period_end: last.period_end,
    filed: filedOn(facts, last.period_end),
    metrics: METRICS.map((metric) => {
      const value = at(metric, last);
      return value === null
        ? notReported(metric)
        : figure(metric, value, last.period_end, "year", [at(metric, before), before?.period_end ?? ""]);
    }),
  };
}
