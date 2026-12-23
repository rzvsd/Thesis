// The sales of a company as the Today page shows them: the newest quarter, the one that comes next, and the growth of
// the newest eight. Worked out from the quarters kept with its key numbers (_lib/sec/sales_quarters.ts).
import { daysBetween } from "../sec/key_numbers.ts";
import { newYorkDay } from "../sec/results_dates.ts";
import { addDays, type SalesQuarter } from "../sec/sales_quarters.ts";
import type { CompanySecRow } from "../sec/store.ts";

export interface TodayQuarter {
  start: string;
  end: string;
  sales: number;
  year_ago: number | null;
  year_ago_start: string | null;
  year_ago_end: string | null;
  growth: number | null; // percent
  filed: string;
}

export interface TodayNextQuarter {
  start: string;
  end: string; // worked out
  year_ago: number | null;
  year_ago_start: string | null;
  year_ago_end: string | null;
}

export interface TodaySales {
  currency: string;
  last: TodayQuarter;
  // null: a report on the quarter after `last` is already in, but its sales could not be worked out.
  next: TodayNextQuarter | null;
  // The results of `next` are out, the report with its sales is not.
  awaiting: boolean;
  growth: Array<number | null>; // the newest eight quarters, oldest first; the last one is `last`
}

const GROWTH_QUARTERS = 8;
const WEEK = 7;
const QUARTER_DAYS = 13 * WEEK;
// The same quarter can be a day or two longer in a leap year, never a week.
const SAME_LENGTH_DAYS = 3;

export function salesOf(row: CompanySecRow | undefined): TodaySales | null {
  const quarters = row?.quarters ?? [];
  const last = quarters[quarters.length - 1];
  if (!row?.keyNumbers || !last) return null;

  const { currency, years, quarter } = row.keyNumbers;
  const reported = [years[years.length - 1]?.period_end ?? "", quarter?.period_end ?? ""].sort()[1];
  const behind = reported ? daysBetween(last.end, reported) : 0;
  // More than one quarter behind its own reports: it no longer gives sales by quarter.
  if (behind > QUARTER_DAYS * 1.5) return null;
  const next = behind > QUARTER_DAYS / 2 ? null : nextQuarter(quarters, last);

  const results = row.resultsDates?.[0];
  const resultsDay = results ? newYorkDay(new Date(results)) : "";
  return {
    currency,
    last: {
      start: last.start,
      end: last.end,
      sales: last.sales,
      year_ago: last.year_ago,
      year_ago_start: last.year_ago_start,
      year_ago_end: last.year_ago_end,
      growth: growthOf(last),
      filed: last.filed,
    },
    next,
    // A very late report on `last` can come after the end of `next`: results from its own days are not the next ones.
    awaiting: next !== null && resultsDay > next.end && resultsDay > addDays(last.filed, 1),
    growth: growthRow(quarters, last),
  };
}

function growthOf(q: SalesQuarter): number | null {
  if (q.year_ago === null || q.year_ago <= 0) return null;
  const longer = daysBetween(q.start, q.end) - daysBetween(q.year_ago_start!, q.year_ago_end!);
  if (Math.abs(longer) > SAME_LENGTH_DAYS) return null;
  // "+ 0" turns -0 into 0.
  return Math.round((q.sales / q.year_ago - 1) * 1000) / 10 + 0;
}

// Walks back from the newest quarter; one that is not there leaves a gap in its place.
function growthRow(quarters: SalesQuarter[], last: SalesQuarter): Array<number | null> {
  const out: Array<number | null> = [];
  let end = last.end;
  while (out.length < GROWTH_QUARTERS) {
    const quarter = quarters.find((q) => Math.abs(daysBetween(q.end, end)) <= 25);
    out.unshift(quarter ? growthOf(quarter) : null);
    end = quarter ? addDays(quarter.start, -1) : addDays(end, -QUARTER_DAYS);
  }
  return out;
}

function nextQuarter(quarters: SalesQuarter[], last: SalesQuarter): TodayNextQuarter {
  // Three quarters back: the same one a year before.
  const before = quarters.find((q) => {
    const days = daysBetween(q.end, last.end);
    return days >= 235 && days <= 300;
  });
  // Another tag may count something else.
  const same = before?.tag === last.tag ? before : undefined;
  return {
    start: addDays(last.end, 1),
    end: before ? endAfterYear(last, before) : endAfterQuarter(last),
    year_ago: same?.sales ?? null,
    year_ago_start: same?.start ?? null,
    year_ago_end: same?.end ?? null,
  };
}

const isMonthEnd = (day: string) => addDays(day, 1).endsWith("-01");

function monthEnd(day: string, monthsLater: number): string {
  const at = new Date(`${day}T00:00:00Z`);
  return new Date(Date.UTC(at.getUTCFullYear(), at.getUTCMonth() + monthsLater + 1, 0)).toISOString().slice(
    0,
    10,
  );
}

// Some companies close on the last day of a month, others always on the same weekday. One such weekday can fall on the
// last day of a month by chance, so the year before it has to agree.
function closesOnMonthEnd(end: string, yearBefore: string | null, other: string): boolean {
  return isMonthEnd(end) && isMonthEnd(yearBefore ?? other);
}

function endAfterYear(last: SalesQuarter, before: SalesQuarter): string {
  if (closesOnMonthEnd(before.end, before.year_ago_end, last.end)) return monthEnd(before.end, 12);
  // 52 weeks later, or 53 when a week was put in since then: whichever gives the quarter its usual length. Every five
  // or six years one quarter is a week longer (14 weeks, or 17 for a long fourth quarter): not again a year later.
  const weeks = Math.round((daysBetween(before.start, before.end) + 1) / WEEK);
  const usual = (weeks === 14 || weeks === 17 ? weeks - 1 : weeks) * WEEK;
  const off = (end: string) => Math.abs(daysBetween(last.end, end) - usual);
  const ends = [addDays(before.end, 52 * WEEK), addDays(before.end, 53 * WEEK)];
  return off(ends[1]) < off(ends[0]) ? ends[1] : ends[0];
}

function endAfterQuarter(last: SalesQuarter): string {
  return closesOnMonthEnd(last.end, last.year_ago_end, last.end)
    ? monthEnd(last.end, 3)
    : addDays(last.end, QUARTER_DAYS);
}
