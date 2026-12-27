// The share price of one day, from the days that the SEC's "fails to deliver" files hold (month_prices.ts). They do not
// hold every day: a price is always given with its own day. Pure functions.
import type { DayPrices, MonthPrice, MonthPrices } from "./month_prices.ts";

const DAY_MS = 86_400_000;
// Trading days between a report and its price. The report on the page: at most one (owner, D27). The reports before it are
// only there to compare, so any price of that week will do.
export const MAX_AWAY = 1;
export const MAX_AWAY_BEFORE = 5;

// "2026-10-30 270.37;3 269.05": the first day and its price, then the days since the one before and the price.
export function readDays(text: string): MonthPrice[] {
  const out: MonthPrice[] = [];
  let at = NaN;
  for (const part of text ? text.split(";") : []) {
    const [step, price] = part.split(" ");
    at = Number.isNaN(at) ? Date.parse(step) : at + Number(step) * DAY_MS;
    if (Number.isNaN(at) || !(Number(price) > 0)) return out;
    out.push([new Date(at).toISOString().slice(0, 10), Number(price)]);
  }
  return out;
}

// Mondays to Fridays from one day to another. Holidays count too, so a price is never nearer than this says.
export function weekdaysBetween(a: string, b: string): number {
  const [from, to] = a < b ? [a, b] : [b, a];
  let n = 0;
  for (let t = Date.parse(from) + DAY_MS; t <= Date.parse(to); t += DAY_MS) {
    if (![0, 6].includes(new Date(t).getUTCDay())) n++;
  }
  return n;
}

// The price nearest to the day; of two as near, the earlier one, because it holds nothing that came after.
export function priceNear(days: MonthPrice[], day: string, most = MAX_AWAY): MonthPrice | undefined {
  let best: { price: MonthPrice; away: number } | undefined;
  for (const price of days) {
    if (Math.abs(Date.parse(price[0]) - Date.parse(day)) > 9 * DAY_MS) continue;
    const away = weekdaysBetween(price[0], day);
    if (away <= most && (!best || away < best.away)) best = { price, away };
  }
  return best?.price;
}

// New shares for one old share in every split after the day.
export function splitsAfter(prices: Pick<MonthPrices, "splits">, day: string): number {
  return prices.splits.filter(([on]) => on > day).reduce((factor, [, ratio]) => factor * ratio, 1);
}

// The prices as they stood on that day: nothing later, and on the share count of then.
export function monthPricesAt(prices: MonthPrices, day: string): MonthPrices {
  const later = splitsAfter(prices, day);
  return {
    points: prices.points.filter(([on]) => on <= day)
      .map(([on, price]) => [on, Number((price * later).toFixed(2))]),
    splits: prices.splits.filter(([on]) => on <= day),
  };
}

export interface ReportDayPrice {
  // The day the report came out.
  filed: string;
  // The day of the price: MAX_AWAY, or MAX_AWAY_BEFORE for the reports before.
  on: string;
  price: number;
}

// The price at each of these reports, `day` being the newest. That one is the price people paid then; the others are on the
// same share count.
export function reportDayPrices(prices: DayPrices, filed: string[], day: string): ReportDayPrice[] {
  const days = readDays(prices.days);
  const near = (one: string) => priceNear(days, one, one === day ? MAX_AWAY : MAX_AWAY_BEFORE);
  const later = splitsAfter(prices, near(day)?.[0] ?? day);
  return filed.flatMap((one) => {
    const found = near(one);
    return found ? [{ filed: one, on: found[0], price: Number((found[1] * later).toFixed(2)) }] : [];
  });
}
