// What a fair judgement of a company needs beside its yearly rows (DECISIONS D40): the growth of a usual year instead of
// the way between two end points, the one-time events its reports name, and the kinds of company whose cash flow says
// something else. Pure TS, never throws. Reported figures are never changed, and nothing is worked out "without" an event:
// where one could have decided a test, the test gives no judgement (D41).
import type { Kind, OneTime } from "../../reading/events.ts";
import { isBeside, isPlain } from "../../reading/reasons.ts";
import type { AnnualFacts, QuarterFacts } from "./fact_pack.ts";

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
 *  after its preferred shares became common ones). That is no "smaller slice". The average of the year in which it was
 *  listed counts them for a part of the year only (Pinterest, 2019). */
export function sharesCompareFrom(rows: AnnualFacts[], shares: Num[], isAverage = false): number {
  const next = rows.findIndex((row, i) =>
    i > 0 && !!row.accession && row.accession !== rows[i - 1].accession
  );
  // All of them from one report: the newest is its own year (SailPoint).
  const own = next < 0 ? rows.length - 1 : next;
  const isFirstReport = !!rows[0]?.accession && (next < 0 ? own > 0 : own > 1);
  if (!isFirstReport) return 0;
  const before = shares.slice(0, own).find((v) => v !== null), after = shares[own];
  return before && after && after > before * (isAverage ? 1.2 : 1.5) ? own : 0;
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
/** ... and from this part of the year's net profit. */
const PART_OF_PROFIT = 0.03;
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

/** The events that pushed a figure toward the side of the line it ended on, when together they are large enough to have
 *  put it there. Half the way to the line is enough, because a report can name one event and pass over another. `way` is
 *  the figure minus its line, in money: above zero when it stands above the line. */
export function deciding(events: Array<{ one: NamedEvent; push: number }>, way: number): NamedEvent[] {
  const pushed = events.filter(({ push }) => way > 0 ? push > 0 : push < 0);
  const total = pushed.reduce((sum, { push }) => sum + Math.abs(push), 0);
  return total * 2 >= Math.abs(way) ? pushed.map(({ one }) => one) : [];
}

// ---------- the company's words on an event ----------

/** An event explains a change from this part of it. */
const PART_OF_CHANGE = 0.25;

/** The events behind the change from one year to the next, largest first: a gain of this year, or a charge of the year
 *  before that did not come again. Only those that push the way the figure went. */
export function behindChange(
  events: NamedEvent[],
  [before, now]: [Num, Num],
  year: number,
): NamedEvent[] {
  if (before === null || now === null || before === now) return [];
  const change = now - before;
  const push = (one: NamedEvent) =>
    one.fiscal_year === year ? one.amount : one.fiscal_year === year - 1 ? -one.amount : 0;
  return events.filter((one) => push(one) / change >= PART_OF_CHANGE)
    .sort((a, b) => Math.abs(push(b)) - Math.abs(push(a)));
}

/** The largest charge of a year that ended with a loss, when it is a good part of that loss. The change from the year
 *  before does not show it where that year lost more (Avis, 2025: a loss of $889M with a $518M write-down in it, after
 *  a loss of $1.8B). */
export function behindLoss(events: NamedEvent[], now: Num, year: number): NamedEvent[] {
  if (now === null || now >= 0) return [];
  return events.filter((one) => one.fiscal_year === year && one.amount / now >= PART_OF_CHANGE)
    .sort((a, b) => a.amount - b.amount).slice(0, 1);
}

const isNumber = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value);

/** What a quarter's events are measured on: the quarter and the same one a year before. */
export type QuarterRows = { now: QuarterFacts; before: QuarterFacts | null };

/** The one-time events behind the change of a figure from the same quarter a year before, largest first. The rules are
 *  those of a year: a quarter is judged on its own sales and profit. The cash is left out: a quarterly report gives it
 *  for the months since the year began. */
export function behindQuarter(
  events: OneTime[],
  { now, before }: QuarterRows,
  of: "sales" | "margin" | "profit",
): NamedEvent[] {
  if (!before || events.length === 0) return [];
  const rows = [before, now] as unknown as AnnualFacts[];
  const [named, field] = of === "sales"
    ? [salesEvents(rows, events), "revenue" as const]
    : of === "margin"
    ? [marginEvents(rows, events), "operating_income" as const]
    : [profitEvents(rows, events), "net_income" as const];
  const [sales, salesBefore] = [now.revenue, before.revenue];
  const [profit, profitBefore] = [now.operating_income, before.operating_income];
  // The margin can fall while the operating income rises with the sales. So its change is counted in money at this
  // quarter's sales: what the operating income would be at the margin of a year before, against what it is.
  const values: [Num, Num] = of !== "margin"
    ? [before[field] ?? null, now[field] ?? null]
    : isNumber(sales) && isNumber(salesBefore) && salesBefore > 0 && isNumber(profit) &&
        isNumber(profitBefore)
    ? [profitBefore / salesBefore * sales, profit]
    : [null, null];
  const scaled = of === "margin" && isNumber(sales) && isNumber(salesBefore) && salesBefore > 0
    ? named.map((one) =>
      one.fiscal_year === now.fiscal_year ? one : { ...one, amount: one.amount / salesBefore * sales }
    )
    : named;
  return behindChange(scaled, values, now.fiscal_year)
    // A sentence on six or nine months alone tells of another period.
    .filter((one) => !isBeside(one.quote, "profit", "quarter"));
}

/** Is this amount in these words? "$6.1 billion" and "$6,100 million" are the same. */
export function tellsAmount(words: string, amount: number): boolean {
  return [...words.matchAll(/(\d[\d,]*(?:\.\d+)?)\s*(billion|million)?/gi)].some(([, digits, unit]) => {
    const value = Number(digits.replaceAll(",", "")) * (/^b/i.test(unit ?? "") ? 1e9 : 1e6);
    return value > 0 && Math.abs(value - Math.abs(amount)) <= Math.abs(amount) * 0.03;
  });
}

/** Points at something that stands before it in the report: "These charges consisted of", "associated with this event". */
const POINTS_BACK =
  /^\W*(?:th(?:is|ese|ose|at|ey)|it|such|excluding|however|both)\b|\b(?:this|these|such) (?:event|matter|charge|gain|item|transaction|amount)s?\b/i;

/** The report's sentence as it can stand on the page: without the mark of a footnote. "" when it cannot stand alone: a
 *  piece of a sentence, one that points back, or one that does not name its year. */
export function eventQuote(
  { quote, fiscal_year }: Pick<NamedEvent, "quote" | "fiscal_year">,
  /** A quarter can end in another calendar year than the fiscal year it belongs to. */
  orYear?: string,
): string {
  const words = quote.replace(/^\s*\(\w{1,2}\)\s*/, "").trim();
  return isPlain(words) && !POINTS_BACK.test(words) &&
      [String(fiscal_year), ...(orYear ? [orYear] : [])].some((year) => words.includes(year))
    ? words
    : "";
}
