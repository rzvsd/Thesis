// The year before a report, one price a month. The fallback for a month of which too many days are missing
// (price_month.ts): most companies have a price in nearly every month. Pure functions.
import type { MonthPrice } from "./month_prices.ts";
import { type Close, type Turn, turnsOf, typicalMove } from "./price_month.ts";

const DAY_MS = 86_400_000;
// The month of the report and the twelve before it.
export const YEAR_MONTHS = 13;
export const MIN_MONTHS_KNOWN = 11;
// In days. An older last price says nothing about the time of the report.
const MAX_AGE = 14;
// The last three months are what the text calls "lately".
const LATELY = 3;

export interface YearRead {
  // `at` is the month, 0 to 12; the last one of each month that we know.
  prices: Close[];
  missing: number;
  percent: number;
  // Changes smaller than this, in percent, are normal for one month of this share.
  typical: number;
  high: Close;
  low: Close;
  // The newest turn below the last price and the newest above it.
  floor?: Turn;
  ceiling?: Turn;
  lately?: { from: Close; percent: number };
}

export type YearAnswer = { ok: true; read: YearRead } | { ok: false; known: number };

const percentOf = (from: number, to: number) => (to / from - 1) * 100;
const monthOf = (day: string) => Number(day.slice(0, 4)) * 12 + Number(day.slice(5, 7)) - 1;

/** `days`: every price we know; `end`: the last trading day before the report. */
export function readYear(days: MonthPrice[], end: string): YearAnswer {
  const first = monthOf(end) - YEAR_MONTHS + 1;
  const last = new Map<number, Close>();
  for (const [on, price] of days) {
    const at = monthOf(on) - first;
    if (on <= end && at >= 0) last.set(at, { on, price, at });
  }
  const prices = [...last.values()].sort((a, b) => a.at - b.at);
  const now = prices[prices.length - 1];
  if (prices.length < MIN_MONTHS_KNOWN || Date.parse(end) - Date.parse(now.on) > MAX_AGE * DAY_MS) {
    return { ok: false, known: prices.length };
  }
  const typical = typicalMove(prices);
  const turns = turnsOf(prices, typical);
  const from = prices.find((one) => one.at >= now.at - LATELY && one !== now);
  return {
    ok: true,
    read: {
      prices,
      missing: YEAR_MONTHS - prices.length,
      percent: percentOf(prices[0].price, now.price),
      typical,
      high: prices.reduce((a, b) => b.price > a.price ? b : a),
      low: prices.reduce((a, b) => b.price < a.price ? b : a),
      floor: turns.findLast((one) => one.kind === "low" && one.price < now.price),
      ceiling: turns.findLast((one) => one.kind === "high" && one.price > now.price),
      lately: from && { from, percent: percentOf(from.price, now.price) },
    },
  };
}
