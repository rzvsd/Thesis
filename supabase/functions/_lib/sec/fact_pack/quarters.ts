// Copy of apps/dexter-worker/src/fact-pack/quarters.ts, kept the same by its tests/fact-pack/copy.test.ts. Change that file, then copy it here.
// The fiscal quarters of a company from its 10-Qs and 10-Ks, one row each, on the same names, currency and share basis
// as the yearly rows (companyfacts.ts). The rules, because a wrong number is worse than none:
// - A quarter's name comes from its place in the company's fiscal year (the yearly rows know where a year starts and
//   ends), never from the fy and fp a report carries.
// - As in the yearly rows the latest report wins, so a quarter and the same quarter a year before stand as the newest
//   report puts them side by side. Sales, gross profit, operating income and net income of one quarter come from one
//   report, or from another one that counts the quarter the same way. Otherwise there is a gap: Honeywell without the
//   part it split off has half the sales, and a margin over two reports would be wrong.
// - Quarters that only older reports give, from before the company counted its sales anew, say so (`recounted_since`).
// - A quarter nobody wrote down is the longer period minus the shorter one: same SEC name, same first day, and both
//   counted the same way. A company can count anew twice in a row (DuPont, 2025), so it is not enough that both have
//   changed: no recount may lie between the two reports, also one filed later can hold the shorter one. When none fits,
//   an earlier pair of reports, else a gap.
// - One SEC name per figure for all quarters. Another name fills in only when a report shows both with one amount.
// - Per-share values and share counts come from the quarter's own report and are then moved to the latest share basis.
import {
  type AnnualMapping,
  type CompanyFactsJson,
  days,
  FactIndex,
  isCountedLate,
  isRecount,
  isSameShares,
  isSplit,
  quarterEnd,
  RECOUNT,
  type XbrlFact,
} from "./companyfacts.ts";
import {
  type FieldName,
  type FieldSpec,
  g,
  isThousandth,
  near,
  OTHER_PLANT_FIELD,
  OTHERS_PROFIT,
  sharesOf,
  US_GAAP_FIELDS,
  US_GAAP_REVENUE,
  wholeCosts,
} from "./fields.ts";
import { addedUp, linkQuarters, type Printed } from "./linked.ts";
import { adjustForSplits, type SplitRow } from "./splits.ts";
import { BALANCE_DAY } from "./tied.ts";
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
/** 11 to 17 weeks, from the first day to the last: a few companies have one long quarter. Four months are none: FedEx
 *  gave its first report after a change of its fiscal year on June to September. */
const isQuarterLong = (length: number) => length >= 75 && length <= 118;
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
  const expected = addDays(lastYear.period_end, 1);
  const moved = movedYears(anchors, about, lastYear, expected);
  years.push({
    fiscalYear: lastYear.fiscal_year + 1,
    start: expected,
    end: moved[0] ? addDays(moved[0].start, -1) : addDays(expected, 371),
    row: undefined,
  });
  for (const { fiscalYear, start } of moved) {
    years.push({ fiscalYear, start, end: addDays(start, 371), row: undefined });
  }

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
        if (!quarter || quarter === 1 || !given) continue;
        next = given;
      }
      add(fiscalYear, quarter, next, report.end, report);
      next = addDays(report.end, 1);
      if (quarter === 3) thirdEnd = report.end;
    }
    const own = row?.accession ? about.get(row.accession) : undefined;
    if (thirdEnd && own?.end === end && isQuarterLong(days(thirdEnd, end) - 1)) {
      add(fiscalYear, 4, addDays(thirdEnd, 1), end, own);
    }
  }
  return out;
}

/** Years that began on another day than the one after the last yearly report: the company moved its fiscal year (Under
 *  Armour, from January to April 2022). Only where a report counts from that day and its own tags fit. */
function movedYears(
  anchors: XbrlFact[],
  about: Map<string, XbrlFact>,
  lastYear: AnnualFacts,
  expected: string,
): Array<{ fiscalYear: number; start: string }> {
  const out = new Map<string, number>();
  for (const report of about.values()) {
    if (!report.form.startsWith("10-Q") || report.end <= lastYear.period_end) continue;
    const start = anchors
      .filter((fact) =>
        fact.accn === report.accn && fact.end === report.end && days(fact.start!, fact.end) <= 310
      )
      .reduce((first, fact) => (fact.start! < first ? fact.start! : first), report.end);
    const quarter = Math.round((days(start, report.end) + 1) / 91.3);
    if (
      days(expected, start) > 20 && report.fp === `Q${quarter}` && (report.fy ?? 0) > lastYear.fiscal_year
    ) {
      out.set(start, report.fy!);
    }
  }
  return [...out].map(([start, fiscalYear]) => ({ fiscalYear, start })).sort((
    a,
    b,
  ) => (a.start < b.start ? -1 : 1));
}

interface Value {
  value: number;
  /** The report the amount is from; for a longer period minus a shorter one, the report on the longer one. */
  accn: string;
  filed: string;
}

const isStart = (quarter: FiscalQuarter, day: string) => Math.abs(days(day, quarter.period_start)) <= 3;

/** One SEC name read quarter by quarter. */
class QuarterReader {
  private readonly cache = new Map<string, XbrlFact[]>();

  private readonly recounted = new Map<string, string[]>();

  constructor(
    readonly index: FactIndex,
    readonly currency: string,
    /** Reports are compared on periods that end after this day. */
    private readonly since: string,
  ) {}

  /** Facts over a period, in filing order. */
  facts(concept: string, unit = this.currency): XbrlFact[] {
    const key = `${concept}|${unit}`;
    let list = this.cache.get(key);
    if (!list) {
      const isSales = US_GAAP_REVENUE.includes(concept);
      const all = this.index
        .annualFacts(concept, unit)
        .filter((fact) =>
          fact.start && !(isSales && isThousandth(fact.val, this.index.beside(fact, this.currency)))
        )
        .sort(byFiled);
      list = unit === this.currency ? withoutMisdated(all, isSales) : all;
      this.cache.set(key, list);
    }
    return list;
  }

  /** What the reports give for the quarter, newest report first. Figures for other days are not the quarter's. */
  views(concept: string, quarter: FiscalQuarter): Value[] {
    const out: Value[] = [];
    const add = (fact: XbrlFact, value: number) => {
      if (!out.some((view) => view.accn === fact.accn)) {
        out.push({ value, accn: fact.accn, filed: fact.filed });
      }
    };
    for (const fact of [...this.facts(concept)].reverse()) {
      if (fact.end === quarter.period_end && isQuarterFact(fact) && isStart(quarter, fact.start!)) {
        add(fact, fact.val);
      }
    }
    const direct = out.length;
    for (const whole of this.longer(concept, quarter)) {
      const parts = this.parts(concept, quarter, whole).filter((fact) =>
        this.isCountedLike(concept, fact, whole)
      );
      // As it stood when the longer one was filed, else as the next report gave it.
      const part = parts.filter((fact) => fact.filed <= whole.filed).pop() ?? parts[0];
      if (part) add(whole, whole.val - part.val);
    }
    const given = out.slice(0, direct);
    out.sort((a, b) => (a.filed > b.filed ? -1 : a.filed < b.filed ? 1 : 0));
    // An amount the company gave itself is better than the same one worked out.
    const own = given.find((view) => near(view.value, out[0]!.value));
    return own ? [own, ...out.filter((view) => view !== own)] : out;
  }

  /** Does a report give the three months themselves? */
  isOwn(concept: string, quarter: FiscalQuarter): boolean {
    return this.facts(concept).some(
      (fact) => fact.end === quarter.period_end && isQuarterFact(fact) && isStart(quarter, fact.start!),
    );
  }

  /** Amounts over the months up to the quarter's last day, the longest first. */
  longer(concept: string, { period_end }: FiscalQuarter): XbrlFact[] {
    return this.facts(concept)
      .filter((fact) => fact.end === period_end && days(fact.start!, fact.end) > 122)
      .filter((fact) => days(fact.start!, fact.end) <= 380)
      .sort((a, b) => days(b.start!, b.end) - days(a.start!, a.end) || byFiled(b, a));
  }

  /** Amounts over the same months without the quarter, in filing order. */
  parts(concept: string, quarter: FiscalQuarter, whole: XbrlFact): XbrlFact[] {
    return this.facts(concept).filter((fact) =>
      fact.start === whole.start && isStart(quarter, addDays(fact.end, 1))
    );
  }

  /** Do the reports of the two facts count this figure the same way? */
  private isCountedLike(concept: string, a: XbrlFact, b: XbrlFact): boolean {
    let days = this.recounted.get(concept);
    if (!days) {
      days = recounts(this, [concept], this.since, (x, y) => !isSame(Math.abs(x), Math.abs(y)));
      this.recounted.set(concept, days);
    }
    const age = (fact: XbrlFact) => days.filter((day) => fact.filed <= day).length;
    if (age(a) !== age(b) || this.hasSignSlip(concept, a) || this.hasSignSlip(concept, b)) return false;
    // Two recounts with nothing between that tells them apart look like one. But after the second, the later report
    // stands further from the first way of counting than the earlier one.
    const [early, late] = (a.filed <= b.filed ? [a, b] : [b, a]).map((fact) => this.moved(concept, fact));
    const further = Math.abs(1 - late!.by) - Math.abs(1 - early!.by);
    return age(early!.from) !== age(late!.from) || further <= Math.max(RECOUNT, Math.abs(1 - early!.by) / 4);
  }

  /** Another report gives the amount of these months with the other sign (Starbucks and PVH, 2024): one has a slip. */
  private hasSignSlip(concept: string, fact: XbrlFact): boolean {
    return this.facts(concept).some(
      (other) =>
        other.start === fact.start && other.end === fact.end && fact.val !== 0 && other.val === -fact.val,
    );
  }

  /** How much of the amount is left in this report, compared with the first report on the same months, and that one
   *  with the first report on the months a year before. */
  private moved(concept: string, fact: XbrlFact): { by: number; from: XbrlFact } {
    const facts = this.facts(concept);
    const firstOf = (one: XbrlFact) =>
      facts.find((other) => other.start === one.start && other.end === one.end)!;
    const first = firstOf(fact);
    const before = facts.find(
      (other) =>
        other.accn === first.accn && isYearBefore(other.end, first.end) &&
        isYearBefore(other.start!, first.start!),
    );
    const share = (now: XbrlFact, then: XbrlFact) =>
      then.val === 0 || isSame(Math.abs(now.val), Math.abs(then.val)) ? 1 : now.val / then.val;
    const by = share(fact, first);
    return before ? { by: by * share(before, firstOf(before)), from: firstOf(before) } : { by, from: first };
  }

  /** Reports show both names for the same months, always with one amount. Freeport changed the name in 2026: no report
   *  has both, but the new ones give the months of a year ago again. */
  isSame(a: string, b: string): boolean {
    const both = this.facts(a).flatMap((fact) =>
      this.facts(b)
        .filter((one) => one.start === fact.start && one.end === fact.end)
        .map((one) => ({
          isBeside: one.accn === fact.accn,
          isRecent: fact.end >= this.since,
          agrees: near(one.val, fact.val),
        }))
    );
    const beside = both.filter((one) => one.isBeside);
    const later = both.filter((one) => one.isRecent);
    const isRenamed = !beside.some((one) => one.isRecent) && later.length >= 3 &&
      later.every((one) => one.agrees);
    return (beside.length > 0 && beside.every((one) => one.agrees)) || isRenamed;
  }
}

/** Slips in reports, for the facts of one name with a first day: a quarterly report gives a quarter under the dates of a
 *  year (Comfort Systems, 2026), or a yearly one its year under the dates of the last quarter: a second time (Tractor
 *  Supply, 2025), or only there (L3Harris, 2025). Those sales are the nine months before and one more quarter like them. */
export function withoutMisdated<Fact extends Pick<XbrlFact, "start" | "end" | "val" | "accn" | "form">>(
  facts: Fact[],
  isSales: boolean,
): Fact[] {
  const length = (fact: Fact) => days(fact.start!, fact.end);
  const isYear = (fact: Fact) => length(fact) > 340;
  const years = new Set(
    facts.filter(isYear).flatMap((fact) => [fact.end, `${fact.accn} ${fact.end} ${fact.val}`]),
  );
  const yearly = facts.filter((fact) => isYear(fact) && fact.form.startsWith("10-K"));
  const isFar = (a: Fact, b: Fact) => Math.abs(a.val - b.val) > Math.abs(b.val) / 4;
  const isRounded = (a: Fact, b: Fact) =>
    a.val !== b.val && [1e5, 1e6].some((step) => a.val % step === 0 && Math.abs(a.val - b.val) <= step / 2);
  const isAlsoNineMonths = (fact: Fact) => {
    const nine = facts
      .filter((one) => Math.abs(days(one.end, fact.start!) - 1) <= 3 && Math.abs(length(one) - 273) <= 10)
      .pop()?.val;
    const more = nine && nine > 0 ? (fact.val - nine) / (nine / 3) : 0;
    return more > 0.6 && more < 1.6;
  };
  return facts.filter((fact) => {
    // A quarterly report can also give the year anew, counted in another way (MercadoLibre, 2024): that stays, but not
    // the same amount rounded (Palvella, 2025).
    if (isYear(fact)) {
      return fact.form.startsWith("10-K") ||
        !yearly.some((one) => one.end === fact.end && (isFar(fact, one) || isRounded(fact, one)));
    }
    if (fact.val === 0 || length(fact) > 122 || !fact.form.startsWith("10-K")) return true;
    return !years.has(`${fact.accn} ${fact.end} ${fact.val}`) &&
      !(isSales && !years.has(fact.end) && isAlsoNineMonths(fact));
  });
}

type Read = (quarter: FiscalQuarter) => Value[];
interface Reading {
  read: Read;
  /** The names it reads, all with one amount. */
  names: string[];
}

/** Reads one figure under one name: the one of the yearly rows, else the first that the newest quarter has. */
function readerOf(
  reader: QuarterReader,
  spec: FieldSpec,
  quarters: FiscalQuarter[],
  yearly: string | undefined,
): Reading {
  // Whether the profit counts the part of others shows in the newest year: a quarter that is worked out has no profit
  // per share to tell it.
  const takesOff = (concept: string, name: string) => {
    if (spec.field !== "net_income") return true;
    const year = reader.facts(concept).filter((fact) => days(fact.start!, fact.end) > 340).pop();
    const beside = year && reader.index.beside(year, reader.currency);
    // No part of others in that year: they can have come since (Medline, listed in 2025).
    return !beside || beside(OTHERS_PROFIT) === undefined || !!spec.less?.(year.val, name, beside);
  };
  const values = (concept: string, quarter: FiscalQuarter): Value[] => {
    const found = reader.views(concept, quarter);
    // Cash paid. Below zero is a payment only where the company writes its payments that way.
    const writesBelowZero = spec.positive && reader.facts(concept).every((fact) => fact.val <= 0);
    return found.flatMap((view) => {
      const beside = (name: string) => {
        const others = reader.views(g(name), quarter);
        return (others.find((other) => other.accn === view.accn) ?? others[0])?.value;
      };
      const name = concept.slice(concept.indexOf(":") + 1);
      if (spec.fits && !spec.fits(view.value, name, beside)) return [];
      const less = takesOff(concept, name) ? (spec.less?.(view.value, name, beside) ?? 0) : 0;
      if (less) return [{ ...view, value: view.value - less }];
      if (!spec.positive || view.value >= 0) return [view];
      return writesBelowZero ? [{ ...view, value: -view.value }] : [];
    });
  };
  // Given, but the two amounts to subtract are counted in different ways. Another name then helps only with three months
  // of its own: worked out, it counts something else (General Electric's cash without the parts it sold).
  const isRefused = (concept: string, quarter: FiscalQuarter) =>
    reader
      .longer(concept, quarter)
      .some(
        (whole) =>
          reader.parts(concept, quarter, whole).length > 0 &&
          (!spec.fits ||
            spec.fits(
              whole.val,
              concept.slice(concept.indexOf(":") + 1),
              reader.index.beside(whole, reader.currency),
            )),
      );
  const names = [...spec.concepts].sort((a, b) => Number(b === yearly) - Number(a === yearly));
  for (const quarter of [...quarters].reverse()) {
    const refused = names.find((name) =>
      reader.views(name, quarter).length === 0 && isRefused(name, quarter)
    );
    const isBefore = (name: string) => !refused || names.indexOf(name) < names.indexOf(refused);
    const main = names.find((name) =>
      values(name, quarter).length > 0 && (isBefore(name) || reader.isOwn(name, quarter))
    ) ??
      refused;
    if (!main) {
      continue;
    }
    const all = [
      main,
      ...names.filter((name) =>
        name !== main && reader.isSame(name, main)
      ),
    ];
    return { names: all, read: (day) => all.flatMap((name) => values(name, day)) };
  }
  return { names: [], read: () => [] };
}

/** The figures of one quarter as one report counts it: the newest that gives the first figure of the list. What that
 *  report leaves out comes from another one only when the two agree on that first figure and on every other that both
 *  give. */
function oneCount(figures: Value[][]): { report: Value | undefined; values: Array<number | undefined> } {
  const lead = figures.find((views) => views.length > 0);
  const report = lead?.[0];
  if (!lead || !report) return { report: undefined, values: figures.map(() => undefined) };
  const given = (views: Value[], accn: string) => views.find((view) => view.accn === accn)?.value;
  const agrees = (accn: string) =>
    given(lead, accn) !== undefined &&
    figures.every((views) => {
      const [ours, theirs] = [given(views, report.accn), given(views, accn)];
      return ours === undefined || theirs === undefined || near(theirs, ours);
    });
  return {
    report,
    values: figures.map((views) =>
      given(views, report.accn) ?? views.find((view) => agrees(view.accn))?.value
    ),
  };
}

/** One amount, also when a later report rounds it to whole millions or thousands (Workday, 2024). */
const isSame = (x: number, y: number) => {
  const step = [x, y].some((value) => value % 1e6 === 0)
    ? 1e6
    : [x, y].some((value) => value % 1e3 === 0)
    ? 1e3
    : 0;
  return near(x, y) || Math.abs(x - y) <= step / 2;
};

/** The days up to which reports count a figure in an older way, newest first. A later report gave the same months
 *  another amount, for example without a part of the company that was split off since. */
function recounts(
  reader: QuarterReader,
  names: string[],
  since: string,
  isChange: (before: number, after: number) => boolean,
): string[] {
  const reports = new Map<string, { filed: string; sales: Map<string, number> }>();
  for (const name of names) {
    const facts = reader.facts(name).filter((fact) => fact.end >= since);
    for (const fact of facts) {
      const report = reports.get(fact.accn) ?? { filed: fact.filed, sales: new Map<string, number>() };
      reports.set(fact.accn, report);
      report.sales.set(`${fact.start} ${fact.end}`, fact.val);
      // Nine months without their last three are the first six.
      const last = facts.find((one) => one.accn === fact.accn && one.end === fact.end && isQuarterFact(one));
      if (last && last.start! > fact.start!) {
        const rest = `${fact.start} ${addDays(last.start!, -1)}`;
        if (!report.sales.has(rest)) report.sales.set(rest, fact.val - last.val);
      }
    }
  }
  const all = [...reports.values()].sort((a, b) => (a.filed < b.filed ? -1 : 1));
  const compare = (
    a: (typeof all)[number],
    b: (typeof all)[number],
    fits: (x: number, y: number) => boolean,
  ) => [...a.sales].some(([months, value]) => b.sales.has(months) && fits(value, b.sales.get(months)!));

  const out: string[] = [];
  let pool = all;
  for (;;) {
    const old = [...pool].reverse().find((a) =>
      pool.some((b) => b.filed > a.filed && compare(a, b, isChange))
    );
    if (!old) return out;
    const news = pool.find((b) => b.filed > old.filed && compare(old, b, isChange))!;
    let until = old.filed;
    // Reports in between that still agree with the older ones. One quarter can be hardly touched by a recount (CVS,
    // 2023), so no other months may differ.
    for (const report of pool) {
      if (report.filed <= until || report.filed >= news.filed) continue;
      const before = pool.filter((a) => a.filed <= until);
      if (
        before.some((a) => compare(a, report, isSame)) && !before.some((a) => compare(a, report, isChange))
      ) {
        until = report.filed;
      }
    }
    out.push(until);
    pool = pool.filter((report) => report.filed <= until);
  }
}

/** A per-share value or share count of the quarter's own report, or of a correction to it. */
function ownFact(
  reader: QuarterReader,
  field: FieldName,
  unit: string,
  quarter: FiscalQuarter,
  accession = quarter.accession,
): XbrlFact | undefined {
  const { concepts, fits } = specOf(field);
  // The size of a share count is judged beside the row's own figures.
  const isIt = (fact: XbrlFact, concept: string) =>
    field === "shares_diluted" ||
    !fits ||
    fits(fact.val, concept.slice(concept.indexOf(":") + 1), reader.index.beside(fact, reader.currency));
  for (const concept of concepts) {
    const found = reader
      .facts(concept, unit)
      .filter(
        (fact) =>
          fact.end === quarter.period_end &&
          isQuarterFact(fact) &&
          Math.abs(days(fact.start!, quarter.period_start)) <= 3 &&
          (fact.accn === accession ||
            (accession === quarter.accession &&
              fact.form.endsWith("/A") &&
              days(quarter.filed, fact.filed) < 300)) &&
          isIt(fact, concept),
      )
      .pop();
    if (found) return found;
  }
  return undefined;
}

function sharesOutstanding(index: FactIndex, quarter: FiscalQuarter, average?: number): number | undefined {
  const own = (concept: string, fits: (fact: XbrlFact) => boolean) =>
    index.annualFacts(concept, "shares").filter((fact) => fact.accn === quarter.accession && fits(fact)).pop()
      ?.val;
  const cover = own("dei:EntityCommonStockSharesOutstanding", (fact) => fact.end >= quarter.period_end);
  const lastDay = own(
    g("CommonStockSharesOutstanding"),
    (fact) => fact.end === quarter.period_end && !fact.start,
  );
  return isCountedLate(cover, lastDay, average) ? lastDay : cover ?? lastDay;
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

/** What each report gives over a time, in money and per share, under every name of the SEC's file. Read on first use. */
function printedBy(json: CompanyFactsJson, currency: string): (report: string) => Printed[] {
  let reports: Map<string, Printed[]> | undefined;
  return (report) => {
    if (!reports) {
      reports = new Map();
      for (const concepts of Object.values(json.facts ?? {})) {
        for (const [name, concept] of Object.entries(concepts ?? {})) {
          for (const unit of [currency, `${currency}/shares`]) {
            for (const fact of concept?.units?.[unit] ?? []) {
              if (!fact?.start || !fact.accn) continue;
              const list = reports.get(fact.accn) ?? [];
              reports.set(fact.accn, list);
              list.push({ name, start: fact.start, end: fact.end, value: fact.val });
            }
          }
        }
      }
    }
    return reports.get(report) ?? [];
  };
}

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
  const since = addDays(quarters[0]!.period_start, -400);
  const reader = new QuarterReader(index, currency, since);
  const lastYear = annual[annual.length - 1]!;
  const read = (spec: FieldSpec) => readerOf(reader, spec, quarters, lastYear.concepts?.[spec.field]);
  const revenue = read(specOf("revenue"));
  const operating = read(specOf("operating_income")).read;
  const net = read(specOf("net_income")).read;
  const gross = read(specOf("gross_profit")).read;
  const costs = read({
    field: "gross_profit",
    kind: "duration",
    unit: "money",
    concepts: wholeCosts((name) => index.isReported(name, quarters[quarters.length - 1]!.period_end)),
  }).read;
  // Left out of the years on purpose: then the quarters have none that was worked out either.
  const hasCosts = lastYear.gross_profit !== undefined;
  const cashFlow = read(specOf("operating_cash_flow"));
  const plants = read(specOf("capex"));
  const capex = (plants.names.length > 0 ? plants : read(OTHER_PLANT_FIELD)).read;
  const older = recounts(reader, revenue.names, since, isRecount);
  const olderCash = recounts(reader, cashFlow.names, since, isRecount);
  const ageOf = (days: string[], report: Value) => days.filter((day) => report.filed <= day).length;
  const recounted = new Map<string, number>();

  const splitRows: SplitRow[] = quarters.map((quarter) => {
    const end = quarter.period_end;
    const year = quarter.fiscal_quarter === 4 ? annual.find((row) => row.period_end === end) : undefined;
    const sales = revenue.read(quarter);
    const less = (hasCosts ? costs(quarter) : []).flatMap((cost) => {
      const beside = sales.find((view) => view.accn === cost.accn);
      return beside ? [{ ...cost, value: beside.value - cost.value }] : [];
    });
    const given = gross(quarter);
    const profits = [...given, ...less.filter((view) => !given.some((one) => one.accn === view.accn))];
    const profitViews = net(quarter);
    const flows = oneCount([sales, profitViews, operating(quarter), profits]);
    const row: AnnualFacts = { fiscal_year: quarter.fiscal_year, period_end: end };
    const [, , , profit] = flows.values;
    [row.revenue, row.net_income, row.operating_income] = flows.values;
    const age = sales.length > 0 ? ageOf(older, flows.report!) : 0;
    if (sales.length > 0) recounted.set(quarter.label, age);
    const cash = oneCount([cashFlow.read(quarter), capex(quarter)]);
    // Sales without a part that was split off, beside cash that still holds it (DuPont, 2024): the two do not fit
    // together. Where the cash was never counted anew, it holds the part in every quarter (Honeywell).
    const isOldCash = !!cash.report && ageOf(older, cash.report) > age && ageOf(olderCash, cash.report) > 0;
    if (!isOldCash) [row.operating_cash_flow, row.capex] = cash.values;
    // More profit than sales: one of the two is not what its name says.
    if (
      profit !== undefined && row.revenue !== undefined && !(row.revenue >= 0 && profit > row.revenue * 1.005)
    ) {
      row.gross_profit = profit;
    }
    if (row.operating_cash_flow !== undefined && row.capex !== undefined) {
      row.free_cash_flow = row.operating_cash_flow - row.capex;
    }
    // The day a year ends is also in the yearly rows: the same figures then.
    const day = year ? undefined : quarterEnd(index, end, quarter.accession, currency);
    for (const field of BALANCE_DAY) row[field] = year ? year[field] : day?.[field]?.value;

    const filed: SplitRow["filed"] = {};
    // A later report that counts the profit anew also gives the profit per share that goes with it, on the same shares.
    const first = profitViews.find((view) => view.accn === quarter.accession)?.value;
    const isAnew = first !== undefined && row.net_income !== undefined && !near(row.net_income, first);
    const own = ownFact(reader, "eps_diluted", `${currency}/shares`, quarter);
    const anew = isAnew
      ? ownFact(reader, "eps_diluted", `${currency}/shares`, quarter, flows.report!.accn)
      : undefined;
    const counted = (fact: XbrlFact) => sharesOf(index.beside(fact, currency));
    const [before, after] = [own, anew].map((fact) => fact && counted(fact));
    // On other shares neither goes with the new profit (NIQ's report from before it was listed counts 100 shares).
    const isAgain = isSameShares(before, after) || isSplit(before, after);
    const isOther = !!before && !!after && !near(own!.val, anew!.val);
    const eps = isAgain ? anew : isOther ? undefined : own;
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
      : sharesOutstanding(index, quarter, row.shares_diluted);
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
      accession: quarter.accession,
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
    const since = recounted.get(quarter.label);
    if (since) out.recounted_since = since;
    return out;
  });
  const hasFlows = (row: QuarterFacts) => row.revenue !== undefined || row.net_income !== undefined;
  const first = facts.findIndex(hasFlows);
  // Last of all: a quarter is set against the one a year before only where its own report gives both (linked.ts).
  const bare = (name: string) => name.slice(name.indexOf(":") + 1);
  linkQuarters(
    facts,
    addedUp(printedBy(json, currency), specOf("capex").concepts.map(bare), specOf("capex").less),
    (field) =>
      [specOf(field), ...(field === "capex" ? [OTHER_PLANT_FIELD] : [])].flatMap((spec) =>
        spec.concepts.map(bare)
      ),
  );
  return {
    quarters: first < 0 ? [] : facts.slice(first),
    splitsSinceYear: splits.filter((split) => (split.filed ?? "") > (lastYear.filing_date ?? "")),
  };
}
