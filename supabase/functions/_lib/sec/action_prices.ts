// The prices that the price action card of a Deep Dive needs: every day we know of the month before the report, and one
// a month of the year before it. Nothing from the report's own day, and all on the share count of then.
import { readDays, splitsAfter } from "./day_prices.ts";
import type { DayPrices, MonthPrice } from "./month_prices.ts";
import { readMonth, sessionsTo } from "./price_month.ts";
import { YEAR_MONTHS } from "./price_year.ts";

const DAY_MS = 86_400_000;
// The SEC publishes a price two to five weeks late. From this many days after the report nothing more will come.
const SETTLED = 45;

export interface ActionPrices {
  source: "SEC";
  // The last trading day before the report.
  end: string;
  days: MonthPrice[];
  // Some of these prices may still come.
  waiting?: true;
}

const shifted = (day: string, by: number) =>
  new Date(Date.parse(day) + by * DAY_MS).toISOString().slice(0, 10);

/** `report`: the day it came out. */
export function actionPrices(prices: DayPrices, report: string, now: Date): ActionPrices {
  const month = sessionsTo(shifted(report, -1));
  const end = month[month.length - 1];
  const first = new Date(Date.UTC(Number(end.slice(0, 4)), Number(end.slice(5, 7)) - YEAR_MONTHS, 1))
    .toISOString().slice(0, 10);
  const later = splitsAfter(prices, end);
  // The monthly prices go back further than the days.
  const all = new Map([...prices.points, ...readDays(prices.days)]);
  const known = [...all].sort(([a], [b]) => (a < b ? -1 : 1)).filter(([on]) => on >= first && on <= end);
  const days = known
    .filter(([on], i) => on >= month[0] || known[i + 1]?.[0].slice(0, 7) !== on.slice(0, 7))
    .map(([on, price]): MonthPrice => [on, Number((price * later).toFixed(2))]);
  const isWaiting = now.getTime() - Date.parse(end) < SETTLED * DAY_MS && !readMonth(days, end).ok;
  return { source: "SEC", end, days, ...(isWaiting ? { waiting: true } : {}) };
}
