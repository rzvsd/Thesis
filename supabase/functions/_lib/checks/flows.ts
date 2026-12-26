// One number of a company (one SEC tag) by quarter and over twelve months, from its yearly and quarterly reports. The
// same rules as sales_quarters.ts, for numbers that can also be negative or are only given for the year so far:
// - a period's amount comes from the company's own report on that period (its newest correction, if there is one);
// - a quarter nobody wrote down is the year so far minus the year so far one report earlier: same tag, same first day;
// - when the reports count the year before in different ways, there is a gap.
import { daysBetween, type Fact, isYear, length } from "../sec/key_numbers.ts";
import { addDays } from "../sec/sales_quarters.ts";

export interface Flow {
  start: string;
  end: string;
  val: number;
}
export interface QuarterFlow extends Flow {
  // The same quarter a year before, counted the same way.
  before: Flow | null;
}

// Two amounts this close are the same one, rounded another way.
const SAME = 0.005;

// 12 to 17 weeks, as in sales_quarters.ts.
const isQuarterLong = (days: number) => days >= 80 && days <= 120;
const isYearBefore = (before: string, end: string) => Math.abs(daysBetween(before, end) - 365) <= 15;
const newest = (facts: Fact[]) =>
  facts.reduce<Fact | undefined>((best, f) => (!best || f.filed > best.filed ? f : best), undefined);

export class Flows {
  // The newest period in a filing is what the filing is about; the others are there to compare with.
  private about = new Map<string, string>();
  private facts: Fact[];

  constructor(facts: Fact[]) {
    this.facts = facts.filter((f) => f.start);
    for (const { accn, end } of this.facts) {
      if (end > (this.about.get(accn) ?? "")) this.about.set(accn, end);
    }
  }

  private isOwn = (f: Fact) => this.about.get(f.accn) === f.end;

  // The own reports on the period that ends that day, the longest stretch first, then the newest report.
  private own(end: string): Fact[] {
    return this.facts.filter((f) => f.end === end && this.isOwn(f))
      .sort((a, b) => length(b) - length(a) || b.filed.localeCompare(a.filed));
  }

  // This report gives an earlier period another amount than that period's own report did.
  private changed(before: Fact): boolean {
    const first = newest(this.own(before.end).filter((f) => f.start === before.start));
    return !!first && Math.abs(before.val - first.val) > Math.abs(first.val) * SAME;
  }

  quarter(end: string): QuarterFlow | null {
    const found = this.quarterAt(end);
    if (!found || found.before) return found;
    // A report without the year before: that quarter's own report.
    const day = this.facts.find((f) => this.isOwn(f) && isYearBefore(f.end, end))?.end;
    const before = day ? this.quarterAt(day) : null;
    return { ...found, before: before && { start: before.start, end: before.end, val: before.val } };
  }

  private quarterAt(end: string): QuarterFlow | null {
    const own = this.own(end);
    const given = own.find((f) => isQuarterLong(length(f)));
    if (given) {
      const before = this.facts.find((f) =>
        f.accn === given.accn && isQuarterLong(length(f)) && isYearBefore(f.end, end)
      );
      return { ...flow(given), before: before ? flow(before) : null };
    }
    for (const all of own) {
      const part = newest(this.facts.filter((f) => isPartOf(f, all) && f.filed <= all.filed));
      if (!part) continue;
      const allBefore = this.facts.find((f) => isBefore(f, all));
      const partBefore = this.facts.find((f) => isBefore(f, part));
      const allChanged = !!allBefore && this.changed(allBefore);
      const partChanged = !!partBefore && this.changed(partBefore);
      // Only one of the two reports counts in a new way: they do not belong together this year either.
      if (allChanged !== partChanged) return null;
      const known = allBefore && partBefore && isPartOf(partBefore, allBefore);
      return { ...rest(part, all), before: known ? rest(partBefore, allBefore) : null };
    }
    return null;
  }

  // The twelve months that end that day: a year as reported, or the last full year, plus this year so far, minus the
  // same months of the year before.
  twelveMonths(end: string): Flow | null {
    const own = this.own(end);
    const year = own.find(isYear);
    if (year) return flow(year);
    for (const soFar of own) {
      const last = this.facts.filter((f) => isYear(f) && this.isOwn(f))
        .filter((f) => daysBetween(f.end, soFar.start!) === 1);
      const full = newest(last);
      if (!full) continue;
      const sameMonths = (f: Fact) => f.start === full.start && isYearBefore(f.end, end);
      const first = newest(this.facts.filter((f) => sameMonths(f) && this.isOwn(f) && f.filed <= full.filed));
      const again = this.facts.find((f) => f.accn === soFar.accn && sameMonths(f));
      const before = first ?? again;
      if (!before) return null;
      // Counted in a new way since the yearly report: that year and these months do not add up.
      if (first && again && Math.abs(first.val - again.val) > Math.abs(full.val) * SAME) return null;
      return { start: addDays(before.end, 1), end, val: full.val - before.val + soFar.val };
    }
    return null;
  }
}

const flow = (f: Fact): Flow => ({ start: f.start!, end: f.end, val: f.val });
const rest = (part: Fact, all: Fact): Flow => ({
  start: addDays(part.end, 1),
  end: all.end,
  val: all.val - part.val,
});
// Same first day, and what is left is one quarter.
const isPartOf = (part: Fact, all: Fact) =>
  part.start === all.start && isQuarterLong(daysBetween(part.end, all.end) - 1);
// The same months a year before, in the same report.
const isBefore = (f: Fact, now: Fact) =>
  f.accn === now.accn && isYearBefore(f.end, now.end) && Math.abs(length(f) - length(now)) <= 15;
