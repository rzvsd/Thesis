// What a fair judgement of a company needs beside its yearly rows (DECISIONS D40): the growth of a usual year instead of
// the way between two end points, the one-time events its reports name, and the kinds of company whose cash flow says
// something else. Pure TS, never throws. Reported figures are never changed: a figure without one-time amounts stands
// beside the reported one.
import type { Kind, OneTime } from "../../reading/events.ts";
import type { AnnualFacts } from "./fact_pack.ts";

type Num = number | null;

export function median(values: number[]): number {
  const v = [...values].sort((a, b) => a - b), mid = v.length >> 1;
  return v.length % 2 ? v[mid] : (v[mid - 1] + v[mid]) / 2;
}

// ---------- companies that always build ----------

/** Power, gas and water companies, and landlords. They pay for lines, plants and buildings with new debt and new shares,
 *  year after year: little free cash and much debt are how they work, and no sign of trouble by themselves. */
export type BuilderKind = "utility" | "property";

/** By the industry code (SIC) that the SEC gives each company. Waste collectors (4953) work like ordinary companies. */
export function builderKind(sic: string | number | null | undefined): BuilderKind | null {
  const code = Number(sic);
  if (code >= 4900 && code <= 4949) return "utility";
  return code === 6798 || (code >= 6512 && code <= 6519) ? "property" : null;
}

export const A_BUILDER: Record<BuilderKind, string> = {
  utility: "a power, gas or water company",
  property: "a property company",
};

export const WHY_NOT_FREE_CASH: Record<BuilderKind, string> = {
  utility:
    "It pays for new lines and plants with borrowed money year after year, so little free cash and much debt are usual there and do not say how well it is doing.",
  property:
    "It pays for new buildings with borrowed money and new shares, and its profit is after large write-offs on buildings, so free cash flow against profit does not say how well it is doing.",
};

// ---------- the growth of a usual year ----------

export interface UsualGrowth {
  /** The middle one of the yearly growth rates: one strong or weak year does not move it. */
  value: number;
  /** How many yearly changes it rests on. */
  years: number;
}

const FEWEST_YEARS = 3;

/** The middle of the last `most` yearly changes up to the last of these years. Null with fewer than three. */
export function usualGrowth(years: number[], values: Num[], most: number): UsualGrowth | null {
  const rates: number[] = [];
  for (let i = 1; i < years.length; i++) {
    const [from, to] = [values[i - 1], values[i]];
    if (years[i] - years[i - 1] !== 1 || years[i] <= years[years.length - 1] - most) continue;
    if (from !== null && from > 0 && to !== null) rates.push((to / from - 1) * 100);
  }
  return rates.length >= FEWEST_YEARS ? { value: median(rates), years: rates.length } : null;
}

/** Sales that go up and down with prices or the economy: a fall is then no news by itself (Cal-Maine's eggs). */
export function swings(years: number[], values: Num[]): { falls: number; of: number } | null {
  const rates: number[] = [];
  for (let i = 1; i < years.length; i++) {
    const [from, to] = [values[i - 1], values[i]];
    if (years[i] - years[i - 1] === 1 && from !== null && from > 0 && to !== null) rates.push(to / from - 1);
  }
  // The newest year does not count: it is the one that is judged.
  const before = rates.slice(0, -1), falls = before.filter((rate) => rate < 0).length;
  return before.filter((rate) => rate < -0.1).length >= 2 ? { falls, of: before.length } : null;
}

/** A loss in the newest year of a company that made a profit in most of the up to five years before it: a bad year, and
 *  not "a loss-making business" (Kraft Heinz after it wrote down its brands). */
export function rareLoss(years: number[], profits: Num[]): { made: number; of: number } | null {
  const newest = years.length - 1, now = profits[newest];
  if (now === undefined || now === null || now >= 0) return null;
  const before = profits.filter((v, i): v is number =>
    v !== null && i < newest && years[i] >= years[newest] - 5
  );
  const made = before.filter((v) => v > 0).length;
  return before.length >= 3 && made * 2 > before.length ? { made, of: before.length } : null;
}

/** From which row on the number of shares can be compared. The years before a company went public have no yearly report of
 *  their own: they stand in the first one, with the few common shares of that time (Snowflake: 45 million, and 300 million
 *  after its preferred shares became common ones). That is no "smaller slice". */
export function sharesCompareFrom(rows: AnnualFacts[], shares: Num[]): number {
  const own = rows.findIndex((row, i) => i > 0 && !!row.accession && row.accession !== rows[i - 1].accession);
  const isFirstReport = own > 1 && !!rows[0].accession;
  if (!isFirstReport) return 0;
  const before = shares.slice(0, own).find((v) => v !== null), after = shares[own];
  return before && after && after > before * 1.5 ? own : 0;
}

// ---------- one-time events ----------

export interface NamedEvent {
  fiscal_year: number;
  kind?: Kind;
  /** With its sign: a payment is below zero. */
  amount: number;
  what: string;
  quote: string;
}

/** A payment counts from this part of the cash the business brought in that year. */
const CASH_MATTERS = 0.1;
/** A charge or gain counts from this part of the year's sales, or of its operating income (CVS lives on 1% of its sales). */
const PROFIT_MATTERS = 0.02;
const PART_OF_OPERATING = 0.2;
/** ... from this part of the year's net profit, and of the change that it stands behind. */
const PART_OF_PROFIT = 0.03;
const PART_OF_CHANGE = 0.2;
/** Sales that came or went with a business count from this part of the sales. */
const SALES_MATTER = 0.005;
/** Kinds that stand above the operating income in most reports, when the report does not say. */
const IN_OPERATING_INCOME = new Set([
  "written_down",
  "court",
  "bought",
  "research",
  "restructuring",
  "accident",
  "program",
]);

/** Never above it, whatever a reader says. */
const NEVER_OPERATING = new Set(["tax", "debt"]);
const isOperating = (one: OneTime) =>
  one.place === "outside"
    ? false
    : one.place === "operating"
    ? !NEVER_OPERATING.has(one.kind)
    : IN_OPERATING_INCOME.has(one.kind);

const isBefore = (a: NamedEvent, b: NamedEvent) =>
  a.fiscal_year - b.fiscal_year || Math.abs(b.amount) - Math.abs(a.amount);

/** Reports name one event as a whole and in parts, so of each kind only the largest of a year counts. */
function largestOfKind(
  events: OneTime[],
  rows: AnnualFacts[],
  matters: (one: OneTime, row: AnnualFacts) => boolean,
) {
  const best = new Map<string, NamedEvent>();
  for (const one of events) {
    const row = rows.find((r) => r.period_end === one.year_end);
    if (!row || one.comes_back || !matters(one, row)) continue;
    const key = `${row.fiscal_year} ${one.kind} ${one.effect}`;
    const known = best.get(key);
    if (known && Math.abs(known.amount) >= one.amount) continue;
    best.set(key, {
      fiscal_year: row.fiscal_year,
      kind: one.kind,
      amount: one.effect === "-" ? -one.amount : one.amount,
      what: one.what,
      quote: one.quote,
    });
  }
  return [...best.values()].sort(isBefore);
}

/** Large payments and receipts inside the cash from the business that the reports name as such. Customers who pay ahead
 *  are no such event: that money is part of the business. */
export const cashEvents = (rows: AnnualFacts[], events: OneTime[]): NamedEvent[] =>
  largestOfKind(
    events,
    rows,
    (one, row) =>
      one.shows === "cash" && one.kind !== "ahead" && typeof row.operating_cash_flow === "number" &&
      one.amount >= Math.abs(row.operating_cash_flow) * CASH_MATTERS,
  );

/** Large charges and gains that move the operating margin. */
export const marginEvents = (rows: AnnualFacts[], events: OneTime[]): NamedEvent[] =>
  largestOfKind(
    events,
    rows,
    (one, row) =>
      one.shows === "profit" && isOperating(one) &&
      typeof row.revenue === "number" &&
      row.revenue > 0 &&
      one.amount >= Math.min(
          row.revenue * PROFIT_MATTERS,
          Math.abs(row.operating_income ?? Infinity) * PART_OF_OPERATING,
        ),
  );

/** Large charges and gains anywhere in the profit. */
export const profitEvents = (rows: AnnualFacts[], events: OneTime[]): NamedEvent[] =>
  largestOfKind(
    events,
    rows,
    (one, row) =>
      one.shows === "profit" && typeof row.net_income === "number" &&
      one.amount >= Math.abs(row.net_income) * PART_OF_PROFIT,
  );

/** Gains that raised the profit and not the free cash flow: a tax allowance released (Abbott, 2024), shares worth more, a
 *  business sold (Johnson & Johnson, 2023: 21 billion). */
export const paperGains = (rows: AnnualFacts[], events: OneTime[]): NamedEvent[] =>
  profitEvents(
    rows,
    events.filter((one) => one.effect === "+" && ["tax", "paper", "sale"].includes(one.kind)),
  );

/** Sales that did not come from the business as it was. */
export const salesEvents = (rows: AnnualFacts[], events: OneTime[]): NamedEvent[] =>
  largestOfKind(
    events,
    rows,
    (one, row) =>
      one.shows === "sales" && typeof row.revenue === "number" && one.amount < row.revenue &&
      one.amount >= row.revenue * SALES_MATTER,
  );

/** The events that pushed a figure the way it went between these two years: a charge now or a gain before for a fall, the
 *  other way round for a rise. The two largest. An event against the way it went explains nothing, and neither does one
 *  that the other year had too, in at least half the size: NextEra wrote its stake down by 0.8 and then by 0.7 billion. */
export function behind(events: NamedEvent[], years: { now: number; before: number }, change: number | null) {
  if (!change) return [];
  const isInBoth = (one: NamedEvent) =>
    events.some((other) =>
      other !== one && one.kind && other.kind === one.kind &&
      other.fiscal_year === years.now + years.before - one.fiscal_year &&
      other.amount / one.amount >= 0.5
    );
  return events.filter((one) =>
    (one.fiscal_year === years.now && Math.sign(one.amount) === Math.sign(change)) ||
    (one.fiscal_year === years.before && Math.sign(one.amount) === -Math.sign(change))
  ).filter((one) => !isInBoth(one) && Math.abs(one.amount) >= Math.abs(change) * PART_OF_CHANGE)
    .sort((a, b) => Math.abs(b.amount) - Math.abs(a.amount)).slice(0, 2);
}

/** The series as it would be without these events. */
export const withoutEvents = (years: number[], values: Num[], events: NamedEvent[]): Num[] =>
  values.map((v, i) =>
    v === null
      ? null
      : events.filter((one) => one.fiscal_year === years[i]).reduce((sum, one) => sum - one.amount, v)
  );
