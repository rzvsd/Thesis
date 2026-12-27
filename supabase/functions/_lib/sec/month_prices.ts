// The share price of a company, one a month for ten years, from the SEC's "fails to deliver" files. A job reads the
// files twice a month and corrects the prices for share splits (jobs/data/run_sec_prices.py). The prices are two to five
// weeks old, so every one goes out with its day. They are kept apart from the prices of other sources.
import { env } from "../../_shared/env.ts";
import type { CompanySecRow } from "./store.ts";

// [day of the price, dollars on today's share count]
export type MonthPrice = [on: string, price: number];
// [first day on the new count, new shares for one old share]
export type PriceSplit = [on: string, ratio: number];

export interface MonthPrices {
  // Oldest first.
  points: MonthPrice[];
  splits: PriceSplit[];
}

// Also every day with a price, about six years back (day_prices.ts reads the text).
export interface DayPrices extends MonthPrices {
  days: string;
}

export type MonthPriceRow = MonthPrices & { ticker: string; days?: string };

export interface MonthPriceStore {
  get(ticker: string): Promise<MonthPrices | undefined>;
  withDays(ticker: string): Promise<DayPrices | undefined>;
  save(file: string, rows: MonthPriceRow[]): Promise<number>;
  // The newest file that was stored to its end.
  file(): Promise<string | null>;
  // Marks the file as done and removes the companies that it gave no prices: their old ones are no longer right.
  finish(file: string): Promise<void>;
  // Every company with its number at the SEC.
  companies(): Promise<Array<{ symbol: string; cik: number }>>;
}

export const SEC_PRICES_URL = "https://www.sec.gov/data-research/sec-markets-data/fails-deliver-data";
export const MAX_COMPANIES = 500;
const MAX_POINTS = 121;
const MIN_POINTS = 12;
const MAX_DAYS_TEXT = 40_000;
const DAYS_TEXT = /^(\d{4}-\d{2}-\d{2} \d+(\.\d+)?(;\d+ \d+(\.\d+)?)*)?$/;
const DAY_MS = 86_400_000;
// A company that left the files has no price any more. Normally the newest is two to five weeks old.
const TOO_OLD_DAYS = 100;
// Below this the profit belongs to another class of share (Berkshire Hathaway reports it per A share).
const MIN_TIMES = 2;
const PUBLISHED_AFTER_DAYS = 60;

// One switch takes the prices out everywhere: the api secret SEC_PRICES=off.
export function monthPricesOn(): boolean {
  return env("SEC_PRICES")?.trim().toLowerCase() !== "off";
}

export interface PriceAgainstProfit {
  price: number;
  price_on: string;
  // The yearly profit per share that was newest at that time.
  eps: number;
  fiscal_year: number;
  times: number;
}

export interface MonthPriceView extends MonthPrices {
  last: { on: string; price: number };
  // null: the profit per share is not known or not in dollars. "loss": the company made none.
  profit_now: PriceAgainstProfit | "loss" | null;
  profit_five_years_ago: PriceAgainstProfit | "loss" | null;
}

// undefined: no chart. `company` gives the yearly profits, when Thesis has them.
export function monthPriceView(
  prices: MonthPrices | undefined,
  company: Pick<CompanySecRow, "history" | "filings"> | undefined,
  now: Date,
): MonthPriceView | undefined {
  const last = prices?.points.at(-1);
  if (!prices || !last || prices.points.length < MIN_POINTS) return undefined;
  if (now.getTime() - Date.parse(last[0]) > TOO_OLD_DAYS * DAY_MS) return undefined;
  const then = pointYearsBefore(prices.points, last[0], 5);
  return {
    ...prices,
    last: { on: last[0], price: last[1] },
    profit_now: againstProfit(last, prices.splits, company),
    profit_five_years_ago: then ? againstProfit(then, prices.splits, company) : null,
  };
}

function pointYearsBefore(points: MonthPrice[], day: string, years: number): MonthPrice | undefined {
  const month = `${Number(day.slice(0, 4)) - years}${day.slice(4, 7)}`;
  return points.find(([on]) => on.startsWith(month));
}

function againstProfit(
  [on, price]: MonthPrice,
  splits: PriceSplit[],
  company: Pick<CompanySecRow, "history" | "filings"> | undefined,
): PriceAgainstProfit | "loss" | null {
  const history = company?.history;
  if (!history || history.currency !== "USD") return null;
  // One American share of a foreign company can stand for several of its own.
  if (company.filings.some((f) => /^(20-F|40-F|6-K)/.test(f.form))) return null;
  const year = history.years.filter((y) => y.period_end && wasPublished(y.period_end, on, company.filings))
    .at(-1);
  // A yearly report older than this misses a year.
  if (!year || Date.parse(on) - Date.parse(year.period_end) > 500 * DAY_MS || year.eps === null) return null;
  if (year.eps <= 0) return "loss";
  // The history can stand on the new shares already: then that split is not taken off again.
  const eps = year.eps * (history.split_since_year ?? 1) / splitSinceReport(splits, company.filings);
  const times = price / eps;
  if (!Number.isFinite(times) || times < MIN_TIMES) return null;
  return { price, price_on: on, eps: round(eps, 4), fiscal_year: year.fiscal_year, times: round(times, 1) };
}

// Whether people could know the profit of the year to `periodEnd` on that day. The yearly report itself says so when it
// is among the newest filings. For older years the date is not kept: large companies have 60 days to publish.
function wasPublished(periodEnd: string, on: string, filings: CompanySecRow["filings"]): boolean {
  const report = filings.find((f) => f.form === "10-K" && f.period_end === periodEnd);
  if (report) return report.accepted_at.slice(0, 10) <= on;
  return Date.parse(on) - Date.parse(periodEnd) >= PUBLISHED_AFTER_DAYS * DAY_MS;
}

// The yearly profits stand on the share count of the newest yearly report, the prices on today's.
function splitSinceReport(splits: PriceSplit[], filings: CompanySecRow["filings"]): number {
  const report = filings.find((f) => f.form === "10-K")?.accepted_at.slice(0, 10);
  // Not among the newest filings: only a split of the last year or so can be missing from it.
  if (!report) return 1;
  return splits.filter(([on]) => on > report).reduce((factor, [, ratio]) => factor * ratio, 1);
}

const round = (value: number, digits: number) => Number(value.toFixed(digits));

const isDay = (value: unknown): value is string =>
  typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value);
const isAmount = (value: unknown): value is number =>
  typeof value === "number" && Number.isFinite(value) && value > 0;

function pairs(value: unknown, max: number): Array<[string, number]> | undefined {
  if (!Array.isArray(value) || value.length > max) return undefined;
  let before = "";
  for (const pair of value) {
    if (
      !Array.isArray(pair) || pair.length !== 2 || !isDay(pair[0]) || !isAmount(pair[1]) || pair[0] <= before
    ) {
      return undefined;
    }
    before = pair[0];
  }
  return value as Array<[string, number]>;
}

// `file` is the newest SEC file and, after the dot, the number of the job's rules.
// The body the job sends: { file, last, companies: [{ symbol, points, splits }] }. A string says what is wrong.
export function parseMonthPrices(
  body: Record<string, unknown>,
): { file: string; last: boolean; rows: MonthPriceRow[] } | string {
  const { file, last, companies } = body;
  if (typeof file !== "string" || !/^\d{6}[ab](\.\d\d)?$/.test(file)) {
    return "file must look like 202611b.02.";
  }
  if (!Array.isArray(companies) || companies.length === 0 || companies.length > MAX_COMPANIES) {
    return `companies must be an array of 1 to ${MAX_COMPANIES} entries.`;
  }
  const rows = new Map<string, MonthPriceRow>();
  for (const company of companies) {
    const { symbol, points, splits, days = "" } = (company ?? {}) as Record<string, unknown>;
    const prices = pairs(points, MAX_POINTS);
    const kept = pairs(splits ?? [], 50);
    if (typeof symbol !== "string" || !/^[A-Z]{1,5}(\.[A-C])?$/.test(symbol) || !prices?.length || !kept) {
      return "Each company needs a symbol, prices by day (oldest first) and splits.";
    }
    if (typeof days !== "string" || days.length > MAX_DAYS_TEXT || !DAYS_TEXT.test(days)) {
      return 'days must look like "2026-10-30 270.37;3 269.05".';
    }
    rows.set(symbol, { ticker: symbol, points: prices, splits: kept, days });
  }
  return { file, last: last === true, rows: [...rows.values()] };
}
